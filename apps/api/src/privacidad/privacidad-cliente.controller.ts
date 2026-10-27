import { Body, Controller, Get, Header, Param, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import {
  idSchema,
  privacidadClienteConsultaSchema,
  privacidadClienteRespuestaSchema,
  consentimientoClienteEntradaSchema,
  consentimientoClienteRevocarSchema,
  entregaAvisoEntradaSchema,
  oposicionClienteEntradaSchema,
  revocarFinalidadClienteSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { Auditar } from '../common/bitacora.interceptor.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { PrivacidadClienteService } from './privacidad-cliente.service.js';
class PrivacidadClienteIdDto extends createZodDto(z.strictObject({ id: idSchema })) {}
class PrivacidadConsentimientoIdDto extends createZodDto(
  z.strictObject({ id: idSchema, consentimiento_id: idSchema }),
) {}
class PrivacidadClienteConsultaDto extends createZodDto(privacidadClienteConsultaSchema) {}
class PrivacidadClienteRespuestaDto extends createZodDto(privacidadClienteRespuestaSchema) {}
class ConsentimientoClienteEntradaDto extends createZodDto(consentimientoClienteEntradaSchema) {}
class ConsentimientoClienteRevocarDto extends createZodDto(consentimientoClienteRevocarSchema) {}
class EntregaAvisoEntradaDto extends createZodDto(entregaAvisoEntradaSchema) {}
class OposicionClienteDto extends createZodDto(oposicionClienteEntradaSchema) {}
class RevocarFinalidadClienteDto extends createZodDto(revocarFinalidadClienteSchema) {}
@ApiTags('privacidad')
@Permisos('privacidad.administrar', 'clientes.ver')
@Controller('clientes/:id/privacidad')
export class PrivacidadClienteController {
  constructor(private readonly privacidad: PrivacidadClienteService) {}
  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    summary: 'Consultar entrega, decisiones por finalidad e historial privado del cliente',
  })
  @Auditar({ accion: 'consultar', entidad_tipo: 'cliente_privacidad', parametro_id: 'id' })
  @ZodResponse({ type: PrivacidadClienteRespuestaDto, status: 200 })
  consultar(@Param() p: PrivacidadClienteIdDto, @Query() q: PrivacidadClienteConsultaDto) {
    return this.privacidad.consultar(p.id, q);
  }
  @Post('entrega')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Registrar entrega declarada del aviso sin inferir consentimiento' })
  @ZodResponse({ type: PrivacidadClienteRespuestaDto, status: 200 })
  entregar(
    @Param() p: PrivacidadClienteIdDto,
    @Body() e: EntregaAvisoEntradaDto,
    @Req() r: Request,
  ) {
    return this.privacidad.entregar(p.id, e, datosAuditoria(r));
  }
  @Post('consentimientos')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    summary: 'Registrar una decisión explícita por finalidad',
    description:
      'Solo dueño, aviso publicado vigente y versión del cliente. Comunicaciones actualiza acepta_contacto; otras finalidades no lo reactivan. Conserva decisiones anteriores.',
  })
  @ZodResponse({ type: PrivacidadClienteRespuestaDto, status: 200 })
  registrar(
    @Param() p: PrivacidadClienteIdDto,
    @Body() e: ConsentimientoClienteEntradaDto,
    @Req() r: Request,
  ) {
    return this.privacidad.registrar(p.id, e, datosAuditoria(r));
  }
  @Post('consentimientos/:consentimiento_id/revocar')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    summary: 'Revocar sin borrar la decisión ni sustituir una autorización posterior',
  })
  @ZodResponse({ type: PrivacidadClienteRespuestaDto, status: 200 })
  revocar(
    @Param() p: PrivacidadConsentimientoIdDto,
    @Body() e: ConsentimientoClienteRevocarDto,
    @Req() r: Request,
  ) {
    return this.privacidad.revocar(p.id, p.consentimiento_id, e, datosAuditoria(r));
  }
  @Post('oposicion')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    summary: 'Retirar contacto y detener recordatorios; no requiere un aviso publicado',
  })
  @ZodResponse({ type: PrivacidadClienteRespuestaDto, status: 200 })
  oponerse(@Param() p: PrivacidadClienteIdDto, @Body() e: OposicionClienteDto, @Req() r: Request) {
    return this.privacidad.oponerse(p.id, e.version, datosAuditoria(r));
  }
  @Post('bloquear')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Bloquear la operación del cliente conservando documentos y saldos' })
  @ZodResponse({ type: PrivacidadClienteRespuestaDto, status: 200 })
  bloquear(@Param() p: PrivacidadClienteIdDto, @Body() e: OposicionClienteDto, @Req() r: Request) {
    return this.privacidad.bloquear(p.id, e.version, datosAuditoria(r));
  }
  @Post('revocar-finalidad')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Revocar las autorizaciones de una finalidad sin borrar la evidencia' })
  @ZodResponse({ type: PrivacidadClienteRespuestaDto, status: 200 })
  revocarFinalidad(
    @Param() p: PrivacidadClienteIdDto,
    @Body() e: RevocarFinalidadClienteDto,
    @Req() r: Request,
  ) {
    return this.privacidad.revocarFinalidad(p.id, e.version, e.finalidad, datosAuditoria(r));
  }
}
