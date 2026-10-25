import { Body, Controller, Get, Header, Query, Post, Param, Req, HttpCode } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  recordatoriosCobroConsultaSchema,
  recordatoriosCobroListaSchema,
  recordatorioCobroSchema,
  recordatorioCobroRespuestaSchema,
  recordatorioCobroMarcarEnviadoEntradaSchema,
  idSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { RecordatoriosConsultaService } from './recordatorios-consulta.service.js';
import { RecordatoriosAtencionService } from './recordatorios-atencion.service.js';
import { datosAuditoria } from '../common/bitacora.service.js';
class RecordatorioIdDto extends createZodDto(z.strictObject({ id: idSchema })) {}
class RecordatorioConfirmarDto extends createZodDto(recordatorioCobroMarcarEnviadoEntradaSchema) {}
class RecordatorioRespuestaDto extends createZodDto(recordatorioCobroSchema) {}
class RecordatorioWhatsappDto extends createZodDto(recordatorioCobroRespuestaSchema) {}
class RecordatoriosConsultaDto extends createZodDto(recordatoriosCobroConsultaSchema) {}
class RecordatoriosListaDto extends createZodDto(recordatoriosCobroListaSchema) {}
@ApiTags('cobranza')
@Permisos('cobranza.ver', 'clientes.ver')
@RequiereCapacidad('ventas')
@Controller('recordatorios-cobro')
export class RecordatoriosController {
  constructor(
    private readonly recordatorios: RecordatoriosConsultaService,
    private readonly atencion: RecordatoriosAtencionService,
  ) {}
  @Post(':id/whatsapp')
  @HttpCode(200)
  @Permisos('cobranza.cobrar', 'clientes.ver')
  @ApiOperation({
    summary: 'Preparar el enlace de WhatsApp de un recordatorio',
    description:
      'Requiere versión y permiso de cobro vigentes. Revalida consentimiento, deuda, teléfono, plantilla, empresa y suscripción. Devuelve el mensaje y saldo actuales; no contacta WhatsApp ni marca enviado.',
  })
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: RecordatorioWhatsappDto, status: 200 })
  whatsapp(@Param() p: RecordatorioIdDto, @Body() e: RecordatorioConfirmarDto) {
    return this.atencion.whatsapp(p.id, e.version);
  }
  @Post(':id/marcar-enviado')
  @HttpCode(200)
  @Permisos('cobranza.cobrar', 'clientes.ver')
  @ApiOperation({
    summary: 'Registrar la confirmación manual de envío',
    description:
      'Revalida permiso, alcance, contacto, teléfono, plantilla y deuda vigentes. Requiere versión. Registra la declaración de la persona; no contacta WhatsApp ni verifica entrega o recepción.',
  })
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: RecordatorioRespuestaDto, status: 200 })
  marcar(@Param() p: RecordatorioIdDto, @Body() e: RecordatorioConfirmarDto, @Req() r: Request) {
    return this.atencion.marcar(p.id, e, datosAuditoria(r));
  }
  @Get()
  @ApiOperation({
    summary: 'Consultar los recordatorios autorizados del día',
    description:
      'Fecha de la empresa por omisión. Cursor por UUID, hasta 50. Omite clientes sin contacto vigente y notas sin deuda. El mensaje usa saldo y plantilla actuales; solo entrega enlace a quien puede cobrar. No envía mensajes.',
  })
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: RecordatoriosListaDto, status: 200 })
  listar(@Query() q: RecordatoriosConsultaDto) {
    return this.recordatorios.listar(q);
  }
}
