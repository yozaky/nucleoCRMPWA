import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import {
  idSchema,
  productoRespuestaSchema,
  productosConsultaSchema,
  productosListaRespuestaSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { ProductosService } from './productos.service.js';

class ProductosConsultaDto extends createZodDto(productosConsultaSchema) {}
class ProductoIdDto extends createZodDto(z.strictObject({ id: idSchema })) {}
class ProductoRespuestaDto extends createZodDto(productoRespuestaSchema) {}
class ProductosListaDto extends createZodDto(productosListaRespuestaSchema) {}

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
}
