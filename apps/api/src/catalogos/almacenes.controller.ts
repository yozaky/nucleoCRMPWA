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
import type { Request } from 'express';
import { z } from 'zod';
import {
  almacenSchema,
  almacenCrearSchema,
  almacenActualizarSchema,
  almacenEliminarSchema,
  almacenesListaRespuestaSchema,
  catalogoConsultaSchema,
  idSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { Auditar } from '../common/bitacora.interceptor.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { AlmacenesService } from './almacenes.service.js';

class AlmacenesConsultaDto extends createZodDto(catalogoConsultaSchema) {}
class AlmacenIdDto extends createZodDto(z.strictObject({ id: idSchema })) {}
class AlmacenCrearDto extends createZodDto(almacenCrearSchema) {}
class AlmacenActualizarDto extends createZodDto(almacenActualizarSchema) {}
class AlmacenEliminarDto extends createZodDto(almacenEliminarSchema) {}
class AlmacenRespuestaDto extends createZodDto(almacenSchema) {}
class AlmacenesListaDto extends createZodDto(almacenesListaRespuestaSchema) {}

@ApiTags('almacenes')
@Permisos('inventario.ver')
@Controller('almacenes')
export class AlmacenesController {
  constructor(private readonly almacenes: AlmacenesService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: AlmacenesListaDto, status: 200 })
  listar(@Query() consulta: AlmacenesConsultaDto) {
    return this.almacenes.listar(consulta);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: AlmacenRespuestaDto, status: 200 })
  consultar(@Param() parametros: AlmacenIdDto) {
    return this.almacenes.consultar(parametros.id);
  }

  @Post()
  @Permisos('inventario.mover')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: AlmacenRespuestaDto, status: 201 })
  crear(@Body() entrada: AlmacenCrearDto, @Req() peticion: Request) {
    return this.almacenes.crear(entrada, datosAuditoria(peticion));
  }

  @Patch(':id')
  @Permisos('inventario.mover')
  @Auditar({ accion: 'actualizar', entidad_tipo: 'almacen', parametro_id: 'id' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: AlmacenRespuestaDto, status: 200 })
  actualizar(
    @Param() parametros: AlmacenIdDto,
    @Body() entrada: AlmacenActualizarDto,
    @Req() peticion: Request,
  ) {
    return this.almacenes.actualizar(parametros.id, entrada, datosAuditoria(peticion));
  }

  @Delete(':id')
  @Permisos('inventario.mover')
  @Auditar({ accion: 'eliminar', entidad_tipo: 'almacen', parametro_id: 'id' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: AlmacenRespuestaDto, status: 200 })
  eliminar(@Param() parametros: AlmacenIdDto, @Body() entrada: AlmacenEliminarDto) {
    return this.almacenes.eliminar(parametros.id, entrada.version);
  }
}
