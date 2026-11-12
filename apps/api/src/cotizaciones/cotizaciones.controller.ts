import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Query,
  Req,
  StreamableFile,
} from '@nestjs/common';
import { ApiTags, ApiProduces, ApiOkResponse } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import type { Request } from 'express';
import {
  idSchema,
  cotizacionCrearEntradaSchema,
  cotizacionActualizarEntradaSchema,
  cotizacionesConsultaSchema,
  cotizacionesListaSchema,
  cotizacionDetalleSchema,
  cotizacionEnviarEntradaSchema,
  cotizacionWhatsappSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { CotizacionesService } from './cotizaciones.service.js';
import { CotizacionPdfService } from './cotizacion-pdf.service.js';
import { CotizacionWhatsappService } from './cotizacion-whatsapp.service.js';
class CotizacionIdDto extends createZodDto(z.strictObject({ id: idSchema })) {}
class CotizacionCrearDto extends createZodDto(cotizacionCrearEntradaSchema) {}
class CotizacionActualizarDto extends createZodDto(cotizacionActualizarEntradaSchema) {}
class CotizacionesConsultaDto extends createZodDto(cotizacionesConsultaSchema) {}
class CotizacionesListaDto extends createZodDto(cotizacionesListaSchema) {}
class CotizacionDetalleDto extends createZodDto(cotizacionDetalleSchema) {}
class CotizacionEstadoDto extends createZodDto(cotizacionEnviarEntradaSchema) {}
// Esquema de unión: no se puede subclasear; se renombra para el esquema OpenAPI.
const CotizacionWhatsappDto = createZodDto(cotizacionWhatsappSchema);
Object.defineProperty(CotizacionWhatsappDto, 'name', { value: 'CotizacionWhatsappDto' });
@ApiTags('cotizaciones')
@Permisos('ventas.ver', 'clientes.ver')
@RequiereCapacidad('ventas')
@Controller('cotizaciones')
export class CotizacionesController {
  constructor(
    private readonly cotizaciones: CotizacionesService,
    private readonly pdf: CotizacionPdfService,
    private readonly whatsapp: CotizacionWhatsappService,
  ) {}
  @Post(':id/whatsapp')
  @Permisos('ventas.cotizar', 'clientes.editar')
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: CotizacionWhatsappDto, status: 200 })
  prepararWhatsapp(@Param() p: CotizacionIdDto, @Body() e: CotizacionEstadoDto) {
    return this.whatsapp.preparar(p.id, e.version);
  }
  @Get(':id/pdf')
  @RequiereCapacidad('cotizacion_pdf')
  @Header('Cache-Control', 'private, no-store')
  @Header('Pragma', 'no-cache')
  @ApiProduces('application/pdf')
  @ApiOkResponse({
    description: 'Cotización privada, con partidas históricas y sin notas internas.',
    schema: { type: 'string', format: 'binary' },
  })
  async descargarPdf(@Param() p: CotizacionIdDto, @Req() r: Request) {
    const pdf = await this.pdf.generar(p.id, datosAuditoria(r));
    return new StreamableFile(pdf.contenido, {
      type: 'application/pdf',
      disposition: `attachment; filename="${pdf.nombre}"`,
      length: pdf.contenido.length,
    });
  }
  @Get()
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: CotizacionesListaDto, status: 200 })
  listar(@Query() consulta: CotizacionesConsultaDto) {
    return this.cotizaciones.listar(consulta);
  }
  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: CotizacionDetalleDto, status: 200 })
  consultar(@Param() parametros: CotizacionIdDto) {
    return this.cotizaciones.consultar(parametros.id);
  }
  @Post()
  @Permisos('ventas.cotizar')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: CotizacionDetalleDto, status: 201 })
  crear(@Body() entrada: CotizacionCrearDto, @Req() peticion: Request) {
    return this.cotizaciones.crear(entrada, datosAuditoria(peticion));
  }
  @Patch(':id')
  @Permisos('ventas.cotizar')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: CotizacionDetalleDto, status: 200 })
  actualizar(
    @Param() parametros: CotizacionIdDto,
    @Body() entrada: CotizacionActualizarDto,
    @Req() peticion: Request,
  ) {
    return this.cotizaciones.actualizar(parametros.id, entrada, datosAuditoria(peticion));
  }
  @Post(':id/enviar')
  @Permisos('ventas.cotizar')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: CotizacionDetalleDto, status: 200 })
  enviar(@Param() p: CotizacionIdDto, @Body() e: CotizacionEstadoDto, @Req() r: Request) {
    return this.cotizaciones.cambiarEstado(p.id, e, 'enviada', datosAuditoria(r));
  }
  @Post(':id/aceptar')
  @Permisos('ventas.cotizar')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: CotizacionDetalleDto, status: 200 })
  aceptar(@Param() p: CotizacionIdDto, @Body() e: CotizacionEstadoDto, @Req() r: Request) {
    return this.cotizaciones.cambiarEstado(p.id, e, 'aceptada', datosAuditoria(r));
  }
  @Post(':id/rechazar')
  @Permisos('ventas.cotizar')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: CotizacionDetalleDto, status: 200 })
  rechazar(@Param() p: CotizacionIdDto, @Body() e: CotizacionEstadoDto, @Req() r: Request) {
    return this.cotizaciones.cambiarEstado(p.id, e, 'rechazada', datosAuditoria(r));
  }
}
