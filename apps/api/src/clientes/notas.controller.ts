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
  notasConsultaSchema,
  notaCrearEntradaSchema,
  notaActualizarEntradaSchema,
  notaEliminarEntradaSchema,
  notaRespuestaSchema,
  notasListaRespuestaSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { Auditar } from '../common/bitacora.interceptor.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { NotasService } from './notas.service.js';

class NotasConsultaDto extends createZodDto(notasConsultaSchema) {}
class NotaClienteIdDto extends createZodDto(z.strictObject({ cliente_id: idSchema })) {}
class NotaIdDto extends createZodDto(z.strictObject({ cliente_id: idSchema, id: idSchema })) {}
class NotaRespuestaDto extends createZodDto(notaRespuestaSchema) {}
class NotasListaDto extends createZodDto(notasListaRespuestaSchema) {}
class NotaCrearDto extends createZodDto(notaCrearEntradaSchema) {}
class NotaActualizarDto extends createZodDto(notaActualizarEntradaSchema) {}
class NotaEliminarDto extends createZodDto(notaEliminarEntradaSchema) {}

@ApiTags('clientes')
@Permisos('clientes.ver')
@RequiereCapacidad('crm')
@Controller('clientes/:cliente_id/notas')
export class NotasController {
  constructor(private readonly notas: NotasService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: NotasListaDto, status: 200 })
  listar(@Param() padre: NotaClienteIdDto, @Query() consulta: NotasConsultaDto) {
    return this.notas.listar(padre.cliente_id, consulta);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: NotaRespuestaDto, status: 200 })
  consultar(@Param() parametros: NotaIdDto) {
    return this.notas.consultar(parametros.cliente_id, parametros.id);
  }

  @Post()
  @Permisos('clientes.editar')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: NotaRespuestaDto, status: 201 })
  crear(@Param() padre: NotaClienteIdDto, @Body() entrada: NotaCrearDto, @Req() peticion: Request) {
    return this.notas.crear(padre.cliente_id, entrada, datosAuditoria(peticion));
  }

  @Patch(':id')
  @Permisos('clientes.editar')
  @Auditar({ accion: 'actualizar', entidad_tipo: 'nota', parametro_id: 'id' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: NotaRespuestaDto, status: 200 })
  actualizar(@Param() parametros: NotaIdDto, @Body() entrada: NotaActualizarDto) {
    return this.notas.actualizar(parametros.cliente_id, parametros.id, entrada);
  }

  @Delete(':id')
  @Permisos('clientes.editar')
  @Auditar({ accion: 'eliminar', entidad_tipo: 'nota', parametro_id: 'id' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: NotaRespuestaDto, status: 200 })
  eliminar(@Param() parametros: NotaIdDto, @Body() entrada: NotaEliminarDto) {
    return this.notas.eliminar(parametros.cliente_id, parametros.id, entrada.version);
  }
}
