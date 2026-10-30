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
  cambiarEmpresaEntradaSchema,
  authEmpresasEntradaSchema,
  authEmpresasRespuestaSchema,
  googleAuthEntradaSchema,
} from 'shared';
import { RegistroService } from './registro.service.js';
import { SesionesService } from './sesiones.service.js';
import { RecuperacionService } from './recuperacion.service.js';
import { GoogleAuthService } from './google-auth.service.js';
import { borrarCookieSesion, conRefresh, entregarSesion } from './transporte-sesion.js';
import { Publico } from './jwt-auth.guard.js';
import { datosAuditoria } from '../common/bitacora.service.js';

class RegistroEntradaDto extends createZodDto(registroEntradaSchema) {}
class LoginEntradaDto extends createZodDto(loginEntradaSchema) {}
class CorreoEntradaDto extends createZodDto(olvidePasswordEntradaSchema) {}
class RestablecerPasswordEntradaDto extends createZodDto(restablecerPasswordEntradaSchema) {}
class RefreshEntradaDto extends createZodDto(refreshEntradaSchema) {}
class CambiarEmpresaDto extends createZodDto(cambiarEmpresaEntradaSchema) {}
class EmpresasEntradaDto extends createZodDto(authEmpresasEntradaSchema) {}
class EmpresasRespuestaDto extends createZodDto(authEmpresasRespuestaSchema) {}
class AuthAccesoRespuestaDto extends createZodDto(authAccesoRespuestaSchema) {}
class VerificarCorreoEntradaDto extends createZodDto(verificarCorreoEntradaSchema) {}
class AuthMensajeRespuestaDto extends createZodDto(authMensajeRespuestaSchema) {}
class DocumentosRegistroRespuestaDto extends createZodDto(documentosRegistroRespuestaSchema) {}
class GoogleAuthEntradaDto extends createZodDto(googleAuthEntradaSchema) {}

@ApiTags('auth')
@Publico()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly registro: RegistroService,
    private readonly sesiones: SesionesService,
    private readonly entorno: ConfigService<EntornoApi, true>,
    private readonly recuperacion: RecuperacionService,
    private readonly googleAuth: GoogleAuthService,
  ) {}

  @Post('google')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ZodResponse({ type: AuthAccesoRespuestaDto, status: 200 })
  async google(
    @Body() entrada: GoogleAuthEntradaDto,
    @Req() peticion: Request,
    @Res({ passthrough: true }) respuesta: Response,
  ) {
    const tokens = await this.googleAuth.autenticar(entrada, datosAuditoria(peticion));
    return entregarSesion(
      tokens,
      peticion,
      respuesta,
      this.entorno.get('NODE_ENV', { infer: true }) === 'production',
    );
  }

  @Post('login')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ZodResponse({ type: AuthAccesoRespuestaDto, status: 200 })
  async login(
    @Body() entrada: LoginEntradaDto,
    @Req() peticion: Request,
    @Res({ passthrough: true }) respuesta: Response,
  ) {
    const tokens = await this.sesiones.login(entrada, datosAuditoria(peticion));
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
  restablecerPassword(@Body() entrada: RestablecerPasswordEntradaDto, @Req() peticion: Request) {
    return this.recuperacion.restablecerPassword(entrada, datosAuditoria(peticion));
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

  @Post('empresas')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ZodResponse({ type: EmpresasRespuestaDto, status: 200 })
  empresas(
    @Body() entrada: EmpresasEntradaDto,
    @Req() peticion: Request,
    @Res({ passthrough: true }) respuesta: Response,
  ) {
    return conRefresh(
      entrada,
      peticion,
      respuesta,
      this.entorno.get('NODE_ENV', { infer: true }) === 'production',
      this.entorno.get('APP_ORIGIN', { infer: true }),
      (token) => this.sesiones.empresas(token, entrada),
    );
  }

  @Post('cambiar-empresa')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ZodResponse({ type: AuthAccesoRespuestaDto, status: 200 })
  async cambiarEmpresa(
    @Body() entrada: CambiarEmpresaDto,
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
      (token) =>
        this.sesiones.cambiarEmpresa(token, entrada.membresia_id, datosAuditoria(peticion)),
    );
    return entregarSesion(tokens, peticion, respuesta, produccion);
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
      (token) => this.sesiones.cerrar(token, todas, datosAuditoria(peticion)),
    );
    borrarCookieSesion(peticion, respuesta, produccion);
    return resultado;
  }

  @Post('registro')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ZodResponse({ type: AuthMensajeRespuestaDto, status: 202 })
  registrar(@Body() entrada: RegistroEntradaDto, @Req() peticion: Request) {
    return this.registro.registrar(entrada, datosAuditoria(peticion));
  }

  @Post('verificar-correo')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ZodResponse({ type: AuthMensajeRespuestaDto, status: 200 })
  verificar(@Body() entrada: VerificarCorreoEntradaDto, @Req() peticion: Request) {
    return this.registro.verificarCorreo(entrada.token, datosAuditoria(peticion));
  }
}
