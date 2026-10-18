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
  UploadedFile,
} from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiProduces, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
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
  productoImagenCargaSchema,
  productoImagenConsultaSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { Auditar } from '../common/bitacora.interceptor.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { CuentaContra } from '../planes/cuenta-contra.interceptor.js';
import { ProductosService } from './productos.service.js';
import { ImagenProductoMultipart } from './imagen-multipart.interceptor.js';

class ProductosConsultaDto extends createZodDto(productosConsultaSchema) {}
class ProductoIdDto extends createZodDto(z.strictObject({ id: idSchema })) {}
class ProductoRespuestaDto extends createZodDto(productoRespuestaSchema) {}
class ProductosListaDto extends createZodDto(productosListaRespuestaSchema) {}
class ProductoCrearDto extends createZodDto(productoCrearSchema) {}
class ProductoActualizarDto extends createZodDto(productoActualizarSchema) {}
class ProductoEliminarDto extends createZodDto(productoEliminarSchema) {}
class ProductoImagenCargaDto extends createZodDto(productoImagenCargaSchema) {}
class ProductoImagenConsultaDto extends createZodDto(productoImagenConsultaSchema) {}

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

  @Get(':id/imagen')
  @Header('Cache-Control', 'no-store')
  @ApiProduces('image/webp')
  @ApiResponse({
    status: 200,
    content: { 'image/webp': { schema: { type: 'string', format: 'binary' } } },
  })
  consultarImagen(
    @Param() parametros: ProductoIdDto,
    @Query() consulta: ProductoImagenConsultaDto,
  ) {
    return this.productos.consultarImagen(parametros.id, consulta.variante);
  }

  @Post(':id/imagen')
  @Permisos('inventario.mover')
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @Auditar({ accion: 'actualizar', entidad_tipo: 'producto', parametro_id: 'id' })
  @ImagenProductoMultipart()
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['version', 'imagen'],
      properties: {
        version: {
          type: 'string',
          pattern: '^[1-9][0-9]{0,9}$',
          maxLength: 10,
          description: 'Versión conocida del producto como texto decimal.',
        },
        imagen: {
          type: 'string',
          format: 'binary',
          description: 'JPEG, PNG o WebP estático de hasta 5 MiB; se verifica el contenido real.',
        },
      },
    },
  })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ProductoRespuestaDto, status: 201 })
  cargarImagen(
    @Param() parametros: ProductoIdDto,
    @Body() entrada: ProductoImagenCargaDto,
    @UploadedFile() archivo: { buffer: Buffer } | undefined,
  ) {
    return this.productos.cargarImagen(parametros.id, entrada.version, archivo?.buffer);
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
