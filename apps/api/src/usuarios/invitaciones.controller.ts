import { Body, Controller, Header, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  authMensajeRespuestaSchema,
  invitacionCrearEntradaSchema,
  invitacionAceptarEntradaSchema,
} from 'shared';
import { Publico } from '../auth/jwt-auth.guard.js';
import { Permisos } from '../auth/permisos.guard.js';
import { InvitacionesService } from './invitaciones.service.js';
import { Auditar } from '../common/bitacora.interceptor.js';

class CrearDto extends createZodDto(invitacionCrearEntradaSchema) {}
class AceptarDto extends createZodDto(invitacionAceptarEntradaSchema) {}
class MensajeDto extends createZodDto(authMensajeRespuestaSchema) {}

@ApiTags('usuarios')
@Permisos('usuarios.administrar')
@Controller('invitaciones')
export class InvitacionesController {
  constructor(private readonly invitaciones: InvitacionesService) {}

  @Post()
  @Auditar({ accion: 'crear', entidad_tipo: 'invitacion' })
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ZodResponse({ type: MensajeDto, status: 202 })
  crear(@Body() entrada: CrearDto) {
    return this.invitaciones.crear(entrada);
  }
}

@ApiTags('auth')
@Publico()
@Controller('invitaciones')
export class AceptarInvitacionController {
  constructor(private readonly invitaciones: InvitacionesService) {}

  @Post('aceptar')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ZodResponse({ type: MensajeDto, status: 200 })
  aceptar(@Body() entrada: AceptarDto) {
    return this.invitaciones.aceptar(entrada);
  }
}
