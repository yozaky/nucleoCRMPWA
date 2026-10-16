import { Body, Controller, Get, Header, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  authMensajeRespuestaSchema,
  documentosRegistroRespuestaSchema,
  registroEntradaSchema,
  verificarCorreoEntradaSchema,
} from 'shared';
import { RegistroService } from './registro.service.js';

class RegistroEntradaDto extends createZodDto(registroEntradaSchema) {}
class VerificarCorreoEntradaDto extends createZodDto(verificarCorreoEntradaSchema) {}
class AuthMensajeRespuestaDto extends createZodDto(authMensajeRespuestaSchema) {}
class DocumentosRegistroRespuestaDto extends createZodDto(documentosRegistroRespuestaSchema) {}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly registro: RegistroService) {}

  @Get('documentos')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: DocumentosRegistroRespuestaDto, status: 200 })
  documentos() {
    return this.registro.documentos();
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
