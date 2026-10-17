import { Body, Controller, Get, Header, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import type { EntornoApi } from '../config/entorno.js';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  authMensajeRespuestaSchema,
  authAccesoRespuestaSchema,
  loginEntradaSchema,
  refreshEntradaSchema,
  documentosRegistroRespuestaSchema,
  registroEntradaSchema,
  verificarCorreoEntradaSchema,
  olvidePasswordEntradaSchema,
  restablecerPasswordEntradaSchema,
} from 'shared';
import { RegistroService } from './registro.service.js';
import { SesionesService } from './sesiones.service.js';
import { RecuperacionService } from './recuperacion.service.js';
import { borrarCookieSesion, conRefresh, entregarSesion } from './transporte-sesion.js';
import { Publico } from './jwt-auth.guard.js';

class RegistroEntradaDto extends createZodDto(registroEntradaSchema) {}
class LoginEntradaDto extends createZodDto(loginEntradaSchema) {}
class CorreoEntradaDto extends createZodDto(olvidePasswordEntradaSchema) {}
class RestablecerPasswordEntradaDto extends createZodDto(restablecerPasswordEntradaSchema) {}
class RefreshEntradaDto extends createZodDto(refreshEntradaSchema) {}
class AuthAccesoRespuestaDto extends createZodDto(authAccesoRespuestaSchema) {}
class VerificarCorreoEntradaDto extends createZodDto(verificarCorreoEntradaSchema) {}
class AuthMensajeRespuestaDto extends createZodDto(authMensajeRespuestaSchema) {}
class DocumentosRegistroRespuestaDto extends createZodDto(documentosRegistroRespuestaSchema) {}

@ApiTags('auth')
@Publico()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly registro: RegistroService,
    private readonly sesiones: SesionesService,
    private readonly entorno: ConfigService<EntornoApi, true>,
    private readonly recuperacion: RecuperacionService,
  ) {}

  @Post('login')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ZodResponse({ type: AuthAccesoRespuestaDto, status: 200 })
  async login(
    @Body() entrada: LoginEntradaDto,
    @Req() peticion: Request,
    @Res({ passthrough: true }) respuesta: Response,
  ) {
    const tokens = await this.sesiones.login(entrada);
    return entregarSesion(
      tokens,
      peticion,
      respuesta,
      this.entorno.get('NODE_ENV', { infer: true }) === 'production',
    );
  }

  @Post('olvide-password')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ZodResponse({ type: AuthMensajeRespuestaDto, status: 202 })
  olvidePassword(@Body() entrada: CorreoEntradaDto) {
    return this.recuperacion.olvidePassword(entrada.correo);
  }

  @Post('restablecer-password')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ZodResponse({ type: AuthMensajeRespuestaDto, status: 200 })
  restablecerPassword(@Body() entrada: RestablecerPasswordEntradaDto) {
    return this.recuperacion.restablecerPassword(entrada);
  }

  @Post('reenviar-verificacion')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ZodResponse({ type: AuthMensajeRespuestaDto, status: 202 })
  reenviarVerificacion(@Body() entrada: CorreoEntradaDto) {
    return this.recuperacion.reenviarVerificacion(entrada.correo);
  }

  @Get('documentos')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: DocumentosRegistroRespuestaDto, status: 200 })
  documentos() {
    return this.registro.documentos();
  }

  @Post('refresh')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ZodResponse({ type: AuthAccesoRespuestaDto, status: 200 })
  async refrescar(
    @Body() entrada: RefreshEntradaDto,
    @Req() peticion: Request,
    @Res({ passthrough: true }) respuesta: Response,
  ) {
    const produccion = this.entorno.get('NODE_ENV', { infer: true }) === 'production';
    const tokens = await conRefresh(
      entrada,
      peticion,
      respuesta,
      produccion,
      this.entorno.get('APP_ORIGIN', { infer: true }),
      (token) => this.sesiones.refrescar(token),
    );
    return entregarSesion(tokens, peticion, respuesta, produccion);
  }

  @Post('logout')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ZodResponse({ type: AuthMensajeRespuestaDto, status: 200 })
  cerrar(
    @Body() entrada: RefreshEntradaDto,
    @Req() peticion: Request,
    @Res({ passthrough: true }) respuesta: Response,
  ) {
    return this.cerrarSesion(entrada, peticion, respuesta, false);
  }

  @Post('logout-todos')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ZodResponse({ type: AuthMensajeRespuestaDto, status: 200 })
  cerrarTodas(
    @Body() entrada: RefreshEntradaDto,
    @Req() peticion: Request,
    @Res({ passthrough: true }) respuesta: Response,
  ) {
    return this.cerrarSesion(entrada, peticion, respuesta, true);
  }

  private async cerrarSesion(
    entrada: RefreshEntradaDto,
    peticion: Request,
    respuesta: Response,
    todas: boolean,
  ) {
    const produccion = this.entorno.get('NODE_ENV', { infer: true }) === 'production';
    const resultado = await conRefresh(
      entrada,
      peticion,
      respuesta,
      produccion,
      this.entorno.get('APP_ORIGIN', { infer: true }),
      (token) => this.sesiones.cerrar(token, todas),
    );
    borrarCookieSesion(peticion, respuesta, produccion);
    return resultado;
  }

  @Post('registro')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ZodResponse({ type: AuthMensajeRespuestaDto, status: 202 })
  registrar(@Body() entrada: RegistroEntradaDto) {
    return this.registro.registrar(entrada);
  }

  @Post('verificar-correo')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ZodResponse({ type: AuthMensajeRespuestaDto, status: 200 })
  verificar(@Body() entrada: VerificarCorreoEntradaDto) {
    return this.registro.verificarCorreo(entrada.token);
  }
}
