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
  etiquetasConsultaSchema,
  etiquetaCrearSchema,
  etiquetaActualizarEntradaSchema,
  etiquetaEliminarEntradaSchema,
  etiquetaSchema,
  etiquetasListaRespuestaSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { Auditar } from '../common/bitacora.interceptor.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { EtiquetasService } from './etiquetas.service.js';

class EtiquetasConsultaDto extends createZodDto(etiquetasConsultaSchema) {}
class EtiquetaIdDto extends createZodDto(z.strictObject({ id: idSchema })) {}
class EtiquetaRespuestaDto extends createZodDto(etiquetaSchema) {}
class EtiquetasListaDto extends createZodDto(etiquetasListaRespuestaSchema) {}
class EtiquetaCrearDto extends createZodDto(etiquetaCrearSchema) {}
class EtiquetaActualizarDto extends createZodDto(etiquetaActualizarEntradaSchema) {}
class EtiquetaEliminarDto extends createZodDto(etiquetaEliminarEntradaSchema) {}

@ApiTags('clientes')
@Permisos('clientes.ver')
@RequiereCapacidad('crm')
@Controller('etiquetas')
export class EtiquetasController {
  constructor(private readonly etiquetas: EtiquetasService) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: EtiquetasListaDto, status: 200 })
  listar(@Query() consulta: EtiquetasConsultaDto) {
    return this.etiquetas.listar(consulta);
  }
  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: EtiquetaRespuestaDto, status: 200 })
  consultar(@Param() parametros: EtiquetaIdDto) {
    return this.etiquetas.consultar(parametros.id);
  }
  @Post()
  @Permisos('clientes.editar')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: EtiquetaRespuestaDto, status: 201 })
  crear(@Body() entrada: EtiquetaCrearDto, @Req() peticion: Request) {
    return this.etiquetas.crear(entrada, datosAuditoria(peticion));
  }
  @Patch(':id')
  @Permisos('clientes.editar')
  @Auditar({ accion: 'actualizar', entidad_tipo: 'etiqueta', parametro_id: 'id' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: EtiquetaRespuestaDto, status: 200 })
  actualizar(@Param() parametros: EtiquetaIdDto, @Body() entrada: EtiquetaActualizarDto) {
    return this.etiquetas.actualizar(parametros.id, entrada);
  }
  @Delete(':id')
  @Permisos('clientes.editar')
  @Auditar({ accion: 'eliminar', entidad_tipo: 'etiqueta', parametro_id: 'id' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: EtiquetaRespuestaDto, status: 200 })
  eliminar(@Param() parametros: EtiquetaIdDto, @Body() entrada: EtiquetaEliminarDto) {
    return this.etiquetas.eliminar(parametros.id, entrada.version);
  }
}
