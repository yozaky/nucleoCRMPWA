import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import type { Request } from 'express';
import {
  idSchema,
  productoCrearSchema,
  productoActualizarSchema,
  productoEliminarSchema,
  productoRespuestaSchema,
  productosConsultaSchema,
  productosListaRespuestaSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { Auditar } from '../common/bitacora.interceptor.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { CuentaContra } from '../planes/cuenta-contra.interceptor.js';
import { ProductosService } from './productos.service.js';

class ProductosConsultaDto extends createZodDto(productosConsultaSchema) {}
class ProductoIdDto extends createZodDto(z.strictObject({ id: idSchema })) {}
class ProductoRespuestaDto extends createZodDto(productoRespuestaSchema) {}
class ProductosListaDto extends createZodDto(productosListaRespuestaSchema) {}
class ProductoCrearDto extends createZodDto(productoCrearSchema) {}
class ProductoActualizarDto extends createZodDto(productoActualizarSchema) {}
class ProductoEliminarDto extends createZodDto(productoEliminarSchema) {}

@ApiTags('productos')
@Permisos('inventario.ver')
@Controller('productos')
export class ProductosController {
  constructor(private readonly productos: ProductosService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ProductosListaDto, status: 200 })
  listar(@Query() consulta: ProductosConsultaDto) {
    return this.productos.listar(consulta);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ProductoRespuestaDto, status: 200 })
  consultar(@Param() parametros: ProductoIdDto) {
    return this.productos.consultar(parametros.id);
  }

  @Post()
  @Permisos('inventario.mover')
  @CuentaContra('productos')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ProductoRespuestaDto, status: 201 })
  crear(@Body() entrada: ProductoCrearDto, @Req() peticion: Request) {
    return this.productos.crear(entrada, datosAuditoria(peticion));
  }

  @Patch(':id')
  @Permisos('inventario.mover')
  @Auditar({ accion: 'actualizar', entidad_tipo: 'producto', parametro_id: 'id' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ProductoRespuestaDto, status: 200 })
  actualizar(@Param() parametros: ProductoIdDto, @Body() entrada: ProductoActualizarDto) {
    return this.productos.actualizar(parametros.id, entrada);
  }

  @Delete(':id')
  @Permisos('inventario.mover')
  @Auditar({ accion: 'eliminar', entidad_tipo: 'producto', parametro_id: 'id' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ProductoRespuestaDto, status: 200 })
  eliminar(@Param() parametros: ProductoIdDto, @Body() entrada: ProductoEliminarDto) {
    return this.productos.eliminar(parametros.id, entrada.version);
  }
}
