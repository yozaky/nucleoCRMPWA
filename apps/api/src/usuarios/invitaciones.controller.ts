import { Body, Controller, Header, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  authMensajeRespuestaSchema,
  invitacionCrearEntradaSchema,
  invitacionAceptarEntradaSchema,
  invitacionAceptarRespuestaSchema,
} from 'shared';
import { Publico } from '../auth/jwt-auth.guard.js';
import { Permisos } from '../auth/permisos.guard.js';
import { InvitacionesService } from './invitaciones.service.js';
import { Auditar } from '../common/bitacora.interceptor.js';
import { datosAuditoria } from '../common/bitacora.service.js';

class InvitacionCrearDto extends createZodDto(invitacionCrearEntradaSchema) {}
class InvitacionAceptarDto extends createZodDto(invitacionAceptarEntradaSchema) {}
class InvitacionMensajeDto extends createZodDto(authMensajeRespuestaSchema) {}
class InvitacionAceptadaDto extends createZodDto(invitacionAceptarRespuestaSchema) {}

@ApiTags('usuarios')
@Permisos('usuarios.administrar')
@Controller('invitaciones')
export class InvitacionesController {
  constructor(private readonly invitaciones: InvitacionesService) {}

  @Post()
  @Auditar({ accion: 'crear', entidad_tipo: 'invitacion' })
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ZodResponse({ type: InvitacionMensajeDto, status: 202 })
  crear(@Body() entrada: InvitacionCrearDto) {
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
  @ZodResponse({ type: InvitacionAceptadaDto, status: 200 })
  aceptar(@Body() entrada: InvitacionAceptarDto, @Req() peticion: Request) {
    return this.invitaciones.aceptar(entrada, datosAuditoria(peticion));
  }
}
