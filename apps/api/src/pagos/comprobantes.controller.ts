import { Body, Controller, Get, Header, Param, Post, Req, UploadedFile } from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiProduces, ApiResponse, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import type { Request } from 'express';
import { comprobanteCargaSchema, comprobanteRespuestaSchema, pagoIdSchema } from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { ComprobanteMultipart } from './comprobante-multipart.interceptor.js';
import { ComprobantesService } from './comprobantes.service.js';
class CargaDto extends createZodDto(comprobanteCargaSchema) {}
class ComprobanteDto extends createZodDto(comprobanteRespuestaSchema) {}
class ComprobantePagoIdDto extends createZodDto(pagoIdSchema) {}
@ApiTags('pagos')
@Controller('pagos')
@Permisos('cobranza.ver', 'clientes.ver')
@RequiereCapacidad('ventas')
export class ComprobantesController {
  constructor(private readonly comprobantes: ComprobantesService) {}
  @Get(':id/comprobante')
  @Header('Cache-Control', 'private, no-store')
  @Header('Content-Security-Policy', "default-src 'none'; sandbox")
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiProduces('application/pdf', 'image/webp')
  @ApiResponse({
    status: 200,
    description: 'Comprobante privado del pago, descargado como adjunto.',
  })
  descargar(@Param() p: ComprobantePagoIdDto) {
    return this.comprobantes.descargar(p.id);
  }
  @Post('comprobantes')
  @Permisos('cobranza.cobrar')
  @ComprobanteMultipart()
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['cliente_id', 'comprobante'],
      properties: {
        cliente_id: { type: 'string', format: 'uuid' },
        comprobante: {
          type: 'string',
          format: 'binary',
          description: 'PDF o imagen de hasta 5 MiB; contenido verificado.',
        },
      },
    },
  })
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: ComprobanteDto, status: 201 })
  cargar(
    @Body() e: CargaDto,
    @UploadedFile() f: { buffer: Buffer } | undefined,
    @Req() r: Request,
  ) {
    return this.comprobantes.cargar(e.cliente_id, f?.buffer, datosAuditoria(r));
  }
}
