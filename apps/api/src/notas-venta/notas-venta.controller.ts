import { NotaVentaPdfService } from './nota-venta-pdf.service.js';
import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  Req,
  StreamableFile,
} from '@nestjs/common';
import { ApiHeader, ApiTags, ApiProduces, ApiOkResponse } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import type { Request } from 'express';
import {
  idSchema,
  notaVentaEmitirEntradaSchema,
  notaVentaCancelarComandoSchema,
  notaVentaCrearEntradaSchema,
  notaVentaActualizarEntradaSchema,
  notasVentaConsultaSchema,
  notasVentaListaSchema,
  notaVentaDetalleSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { NotasVentaService } from './notas-venta.service.js';
class NotaVentaIdDto extends createZodDto(z.strictObject({ id: idSchema })) {}
class NotaVentaEmitirDto extends createZodDto(notaVentaEmitirEntradaSchema) {}
class NotaVentaCancelarDto extends createZodDto(notaVentaCancelarComandoSchema) {}
class NotaVentaCrearDto extends createZodDto(notaVentaCrearEntradaSchema) {}
class NotaVentaActualizarDto extends createZodDto(notaVentaActualizarEntradaSchema) {}
class NotasVentaConsultaDto extends createZodDto(notasVentaConsultaSchema) {}
class NotasVentaListaDto extends createZodDto(notasVentaListaSchema) {}
class NotaVentaDetalleDto extends createZodDto(notaVentaDetalleSchema) {}
@ApiTags('notas-venta')
@Permisos('ventas.ver', 'clientes.ver')
@RequiereCapacidad('ventas')
@Controller('notas-venta')
export class NotasVentaController {
  constructor(
    private readonly notasVenta: NotasVentaService,
    private readonly pdf: NotaVentaPdfService,
  ) {}
  @Get(':id/pdf')
  @RequiereCapacidad('cotizacion_pdf')
  @Header('Cache-Control', 'private, no-store')
  @Header('Pragma', 'no-cache')
  @ApiProduces('application/pdf')
  @ApiOkResponse({
    description: 'Nota de venta privada, con saldo vigente y sin costos.',
    schema: { type: 'string', format: 'binary' },
  })
  async descargarPdf(@Param() p: NotaVentaIdDto, @Req() r: Request) {
    const pdf = await this.pdf.generar(p.id, datosAuditoria(r));
    return new StreamableFile(pdf.contenido, {
      type: 'application/pdf',
      disposition: `attachment; filename="${pdf.nombre}"`,
      length: pdf.contenido.length,
    });
  }
  @Post(':id/cancelar')
  @Permisos('ventas.cancelar')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: NotaVentaDetalleDto, status: 200 })
  cancelar(@Param() p: NotaVentaIdDto, @Body() e: NotaVentaCancelarDto, @Req() r: Request) {
    return this.notasVenta.cancelar(p.id, e, datosAuditoria(r));
  }
  @Post(':id/emitir')
  @Permisos('ventas.emitir')
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clave estable para la misma emisión y versión de borrador.',
  })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: NotaVentaDetalleDto, status: 200 })
  emitir(
    @Param() p: NotaVentaIdDto,
    @Body() e: NotaVentaEmitirDto,
    @Headers('idempotency-key') clave: string | undefined,
    @Req() r: Request,
  ) {
    return this.notasVenta.emitir(p.id, e, clave, datosAuditoria(r));
  }
  @Get()
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: NotasVentaListaDto, status: 200 })
  listar(@Query() consulta: NotasVentaConsultaDto) {
    return this.notasVenta.listar(consulta);
  }
  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: NotaVentaDetalleDto, status: 200 })
  consultar(@Param() parametros: NotaVentaIdDto) {
    return this.notasVenta.consultar(parametros.id);
  }
  @Post()
  @Permisos('ventas.emitir')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: NotaVentaDetalleDto, status: 201 })
  crear(@Body() entrada: NotaVentaCrearDto, @Req() peticion: Request) {
    return this.notasVenta.crear(entrada, datosAuditoria(peticion));
  }
  @Patch(':id')
  @Permisos('ventas.emitir')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: NotaVentaDetalleDto, status: 200 })
  actualizar(
    @Param() parametros: NotaVentaIdDto,
    @Body() entrada: NotaVentaActualizarDto,
    @Req() peticion: Request,
  ) {
    return this.notasVenta.actualizar(parametros.id, entrada, datosAuditoria(peticion));
  }
}
