import { Body, Controller, Get, Header, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import type { Request } from 'express';
import {
  idSchema,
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
  constructor(private readonly pedidos: PedidosService) {}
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
