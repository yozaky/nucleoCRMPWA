import { PedidoPdfService } from './pedido-pdf.service.js';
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
  pedidoConfirmarEntradaSchema,
  pedidoCancelarComandoSchema,
  pedidoSurtirEntradaSchema,
  pedidoCrearEntradaSchema,
  pedidoActualizarEntradaSchema,
  pedidosConsultaSchema,
  pedidosListaSchema,
  pedidoDetalleSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { PedidosService } from './pedidos.service.js';
class PedidoIdDto extends createZodDto(z.strictObject({ id: idSchema })) {}
class PedidoConfirmarDto extends createZodDto(pedidoConfirmarEntradaSchema) {}
class PedidoCancelarDto extends createZodDto(pedidoCancelarComandoSchema) {}
class PedidoSurtirDto extends createZodDto(pedidoSurtirEntradaSchema) {}
class PedidoCrearDto extends createZodDto(pedidoCrearEntradaSchema) {}
class PedidoActualizarDto extends createZodDto(pedidoActualizarEntradaSchema) {}
class PedidosConsultaDto extends createZodDto(pedidosConsultaSchema) {}
class PedidosListaDto extends createZodDto(pedidosListaSchema) {}
class PedidoDetalleDto extends createZodDto(pedidoDetalleSchema) {}
@ApiTags('pedidos')
@Permisos('ventas.ver', 'clientes.ver')
@RequiereCapacidad('ventas')
@Controller('pedidos')
export class PedidosController {
  constructor(
    private readonly pedidos: PedidosService,
    private readonly pdf: PedidoPdfService,
  ) {}
  @Get(':id/pdf')
  @RequiereCapacidad('cotizacion_pdf')
  @Header('Cache-Control', 'private, no-store')
  @Header('Pragma', 'no-cache')
  @ApiProduces('application/pdf')
  @ApiOkResponse({
    description: 'Pedido privada, con partidas históricas y sin notas internas.',
    schema: { type: 'string', format: 'binary' },
  })
  async descargarPdf(@Param() p: PedidoIdDto, @Req() r: Request) {
    const pdf = await this.pdf.generar(p.id, datosAuditoria(r));
    return new StreamableFile(pdf.contenido, {
      type: 'application/pdf',
      disposition: `attachment; filename="${pdf.nombre}"`,
      length: pdf.contenido.length,
    });
  }
  @Post(':id/surtir')
  @Permisos('ventas.cotizar')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: PedidoDetalleDto, status: 200 })
  surtir(@Param() p: PedidoIdDto, @Body() e: PedidoSurtirDto, @Req() r: Request) {
    return this.pedidos.surtir(p.id, e, datosAuditoria(r));
  }
  @Post(':id/confirmar')
  @Permisos('ventas.cotizar')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: PedidoDetalleDto, status: 200 })
  confirmar(@Param() p: PedidoIdDto, @Body() e: PedidoConfirmarDto, @Req() r: Request) {
    return this.pedidos.confirmar(p.id, e, datosAuditoria(r));
  }
  @Post(':id/cancelar')
  @Permisos('ventas.cancelar')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: PedidoDetalleDto, status: 200 })
  cancelar(@Param() p: PedidoIdDto, @Body() e: PedidoCancelarDto, @Req() r: Request) {
    return this.pedidos.cancelar(p.id, e, datosAuditoria(r));
  }
  @Get()
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: PedidosListaDto, status: 200 })
  listar(@Query() consulta: PedidosConsultaDto) {
    return this.pedidos.listar(consulta);
  }
  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: PedidoDetalleDto, status: 200 })
  consultar(@Param() parametros: PedidoIdDto) {
    return this.pedidos.consultar(parametros.id);
  }
  @Post()
  @Permisos('ventas.cotizar')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: PedidoDetalleDto, status: 201 })
  crear(@Body() entrada: PedidoCrearDto, @Req() peticion: Request) {
    return this.pedidos.crear(entrada, datosAuditoria(peticion));
  }
  @Patch(':id')
  @Permisos('ventas.cotizar')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: PedidoDetalleDto, status: 200 })
  actualizar(
    @Param() parametros: PedidoIdDto,
    @Body() entrada: PedidoActualizarDto,
    @Req() peticion: Request,
  ) {
    return this.pedidos.actualizar(parametros.id, entrada, datosAuditoria(peticion));
  }
}
