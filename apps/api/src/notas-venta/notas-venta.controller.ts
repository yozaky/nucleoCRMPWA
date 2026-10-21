import { Body, Controller, Get, Header, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import type { Request } from 'express';
import {
  idSchema,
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
  constructor(private readonly notasVenta: NotasVentaService) {}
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
