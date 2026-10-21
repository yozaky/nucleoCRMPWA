import { Body, Controller, Header, Param, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import type { Request } from 'express';
import { z } from 'zod';
import { cotizacionPedidoEntradaSchema, idSchema, pedidoDetalleSchema } from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { PedidosService } from './pedidos.service.js';
class IdDto extends createZodDto(z.strictObject({ id: idSchema })) {}
class ConvertirDto extends createZodDto(cotizacionPedidoEntradaSchema) {}
class PedidoDto extends createZodDto(pedidoDetalleSchema) {}
@ApiTags('pedidos')
@Controller('cotizaciones')
@Permisos('ventas.ver', 'clientes.ver', 'ventas.cotizar')
@RequiereCapacidad('ventas')
export class CotizacionPedidosController {
  constructor(private readonly pedidos: PedidosService) {}
  @Post(':id/convertir')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: PedidoDto, status: 201 })
  convertir(@Param() p: IdDto, @Body() e: ConvertirDto, @Req() r: Request) {
    return this.pedidos.desdeCotizacion(p.id, e, datosAuditoria(r));
  }
}
