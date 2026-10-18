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
  catalogoConsultaSchema,
  categoriaProductoActualizarEntradaSchema,
  categoriaProductoCrearSchema,
  categoriaProductoEliminarSchema,
  categoriaProductoSchema,
  categoriasListaRespuestaSchema,
  idSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { Auditar } from '../common/bitacora.interceptor.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { CategoriasService } from './categorias.service.js';

class CategoriasConsultaDto extends createZodDto(catalogoConsultaSchema) {}
class CategoriaIdDto extends createZodDto(z.strictObject({ id: idSchema })) {}
class CategoriaCrearDto extends createZodDto(categoriaProductoCrearSchema) {}
class CategoriaActualizarDto extends createZodDto(categoriaProductoActualizarEntradaSchema) {}
class CategoriaEliminarDto extends createZodDto(categoriaProductoEliminarSchema) {}
class CategoriaRespuestaDto extends createZodDto(categoriaProductoSchema) {}
class CategoriasListaDto extends createZodDto(categoriasListaRespuestaSchema) {}

@ApiTags('categorias')
@Permisos('inventario.ver')
@Controller('categorias')
export class CategoriasController {
  constructor(private readonly categorias: CategoriasService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: CategoriasListaDto, status: 200 })
  listar(@Query() consulta: CategoriasConsultaDto) {
    return this.categorias.listar(consulta);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: CategoriaRespuestaDto, status: 200 })
  consultar(@Param() parametros: CategoriaIdDto) {
    return this.categorias.consultar(parametros.id);
  }

  @Post()
  @Permisos('inventario.mover')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: CategoriaRespuestaDto, status: 201 })
  crear(@Body() entrada: CategoriaCrearDto, @Req() peticion: Request) {
    return this.categorias.crear(entrada, datosAuditoria(peticion));
  }

  @Patch(':id')
  @Permisos('inventario.mover')
  @Auditar({ accion: 'actualizar', entidad_tipo: 'categoria_producto', parametro_id: 'id' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: CategoriaRespuestaDto, status: 200 })
  actualizar(@Param() parametros: CategoriaIdDto, @Body() entrada: CategoriaActualizarDto) {
    return this.categorias.actualizar(parametros.id, entrada);
  }

  @Delete(':id')
  @Permisos('inventario.mover')
  @Auditar({ accion: 'eliminar', entidad_tipo: 'categoria_producto', parametro_id: 'id' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: CategoriaRespuestaDto, status: 200 })
  eliminar(@Param() parametros: CategoriaIdDto, @Body() entrada: CategoriaEliminarDto) {
    return this.categorias.eliminar(parametros.id, entrada.version);
  }
}
