import { Body, Controller, Delete, Get, Header, Param, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import type { Request } from 'express';
import {
  idSchema,
  clienteEtiquetasConsultaSchema,
  clienteEtiquetaAsignarEntradaSchema,
  clienteEtiquetaEliminarEntradaSchema,
  clienteEtiquetaSchema,
  clienteEtiquetasListaRespuestaSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { Auditar } from '../common/bitacora.interceptor.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { ClienteEtiquetasService } from './cliente-etiquetas.service.js';

class ClienteEtiquetasConsultaDto extends createZodDto(clienteEtiquetasConsultaSchema) {}
class ClienteEtiquetasPadreDto extends createZodDto(z.strictObject({ cliente_id: idSchema })) {}
class ClienteEtiquetaIdDto extends createZodDto(
  z.strictObject({ cliente_id: idSchema, id: idSchema }),
) {}
class ClienteEtiquetaRespuestaDto extends createZodDto(clienteEtiquetaSchema) {}
class ClienteEtiquetasListaDto extends createZodDto(clienteEtiquetasListaRespuestaSchema) {}
class ClienteEtiquetaAsignarDto extends createZodDto(clienteEtiquetaAsignarEntradaSchema) {}
class ClienteEtiquetaEliminarDto extends createZodDto(clienteEtiquetaEliminarEntradaSchema) {}

@ApiTags('clientes')
@Permisos('clientes.ver')
@RequiereCapacidad('crm')
@Controller('clientes/:cliente_id/etiquetas')
export class ClienteEtiquetasController {
  constructor(private readonly etiquetas: ClienteEtiquetasService) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ClienteEtiquetasListaDto, status: 200 })
  listar(@Param() padre: ClienteEtiquetasPadreDto, @Query() consulta: ClienteEtiquetasConsultaDto) {
    return this.etiquetas.listar(padre.cliente_id, consulta);
  }
  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ClienteEtiquetaRespuestaDto, status: 200 })
  consultar(@Param() parametros: ClienteEtiquetaIdDto) {
    return this.etiquetas.consultar(parametros.cliente_id, parametros.id);
  }
  @Post()
  @Permisos('clientes.editar')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ClienteEtiquetaRespuestaDto, status: 200 })
  asignar(
    @Param() padre: ClienteEtiquetasPadreDto,
    @Body() entrada: ClienteEtiquetaAsignarDto,
    @Req() peticion: Request,
  ) {
    return this.etiquetas.asignar(padre.cliente_id, entrada, datosAuditoria(peticion));
  }
  @Delete(':id')
  @Permisos('clientes.editar')
  @Auditar({ accion: 'eliminar', entidad_tipo: 'cliente_etiqueta', parametro_id: 'id' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ClienteEtiquetaRespuestaDto, status: 200 })
  eliminar(@Param() parametros: ClienteEtiquetaIdDto, @Body() entrada: ClienteEtiquetaEliminarDto) {
    return this.etiquetas.eliminar(parametros.cliente_id, parametros.id, entrada.version);
  }
}
