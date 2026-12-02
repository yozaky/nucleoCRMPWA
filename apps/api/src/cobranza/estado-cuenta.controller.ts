import { Controller, Get, Header, Param, Query, Req, StreamableFile } from '@nestjs/common';
import { ApiTags, ApiProduces, ApiOkResponse } from '@nestjs/swagger';
import { z } from 'zod';
import type { Request } from 'express';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  pagoIdSchema,
  estadoCuentaConsultaSchema,
  estadoCuentaRespuestaSchema,
  camposPeriodoCobranza,
  validarPeriodoCobranza,
  monedaNegocioSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { EstadoCuentaService } from './estado-cuenta.service.js';
import { EstadoCuentaPdfService } from './estado-cuenta-pdf.service.js';
import { datosAuditoria } from '../common/bitacora.service.js';
class EstadoCuentaPdfConsultaDto extends createZodDto(
  z
    .strictObject({ ...camposPeriodoCobranza, moneda: monedaNegocioSchema.optional() })
    .superRefine(validarPeriodoCobranza),
) {}
class ClienteCuentaIdDto extends createZodDto(pagoIdSchema) {}
class EstadoCuentaConsultaDto extends createZodDto(estadoCuentaConsultaSchema) {}
class EstadoCuentaRespuestaDto extends createZodDto(estadoCuentaRespuestaSchema) {}
@ApiTags('cobranza')
@Permisos('cobranza.ver', 'clientes.ver')
@RequiereCapacidad('ventas')
@Controller('clientes/:id/estado-de-cuenta')
export class EstadoCuentaController {
  constructor(
    private readonly cuenta: EstadoCuentaService,
    private readonly pdf: EstadoCuentaPdfService,
  ) {}
  @Get('pdf')
  @RequiereCapacidad('cotizacion_pdf')
  @Header('Cache-Control', 'private, no-store')
  @Header('Pragma', 'no-cache')
  @ApiProduces('application/pdf')
  @ApiOkResponse({
    description: 'Estado de cuenta privado con todas las filas del periodo.',
    schema: { type: 'string', format: 'binary' },
  })
  async descargar(
    @Param() p: ClienteCuentaIdDto,
    @Query() q: EstadoCuentaPdfConsultaDto,
    @Req() r: Request,
  ) {
    const pdf = await this.pdf.generar(p.id, q, datosAuditoria(r));
    return new StreamableFile(pdf.contenido, {
      type: 'application/pdf',
      disposition: `attachment; filename="${pdf.nombre}"`,
      length: pdf.contenido.length,
    });
  }
  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: EstadoCuentaRespuestaDto, status: 200 })
  consultar(@Param() p: ClienteCuentaIdDto, @Query() q: EstadoCuentaConsultaDto) {
    return this.cuenta.consultar(p.id, q);
  }
}
