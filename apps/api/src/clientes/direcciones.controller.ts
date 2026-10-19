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
  direccionesConsultaSchema,
  direccionCrearEntradaSchema,
  direccionActualizarEntradaSchema,
  direccionEliminarEntradaSchema,
  direccionSchema,
  direccionesListaRespuestaSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { Auditar } from '../common/bitacora.interceptor.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { DireccionesService } from './direcciones.service.js';

class DireccionesConsultaDto extends createZodDto(direccionesConsultaSchema) {}
class DireccionClienteIdDto extends createZodDto(z.strictObject({ cliente_id: idSchema })) {}
class DireccionIdDto extends createZodDto(z.strictObject({ cliente_id: idSchema, id: idSchema })) {}
class DireccionRespuestaDto extends createZodDto(direccionSchema) {}
class DireccionesListaDto extends createZodDto(direccionesListaRespuestaSchema) {}
class DireccionCrearDto extends createZodDto(direccionCrearEntradaSchema) {}
class DireccionActualizarDto extends createZodDto(direccionActualizarEntradaSchema) {}
class DireccionEliminarDto extends createZodDto(direccionEliminarEntradaSchema) {}

@ApiTags('clientes')
@Permisos('clientes.ver')
@RequiereCapacidad('crm')
@Controller('clientes/:cliente_id/direcciones')
export class DireccionesController {
  constructor(private readonly direcciones: DireccionesService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: DireccionesListaDto, status: 200 })
  listar(@Param() padre: DireccionClienteIdDto, @Query() consulta: DireccionesConsultaDto) {
    return this.direcciones.listar(padre.cliente_id, consulta);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: DireccionRespuestaDto, status: 200 })
  consultar(@Param() parametros: DireccionIdDto) {
    return this.direcciones.consultar(parametros.cliente_id, parametros.id);
  }

  @Post()
  @Permisos('clientes.editar')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: DireccionRespuestaDto, status: 201 })
  crear(
    @Param() padre: DireccionClienteIdDto,
    @Body() entrada: DireccionCrearDto,
    @Req() peticion: Request,
  ) {
    return this.direcciones.crear(padre.cliente_id, entrada, datosAuditoria(peticion));
  }

  @Patch(':id')
  @Permisos('clientes.editar')
  @Auditar({ accion: 'actualizar', entidad_tipo: 'direccion', parametro_id: 'id' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: DireccionRespuestaDto, status: 200 })
  actualizar(@Param() parametros: DireccionIdDto, @Body() entrada: DireccionActualizarDto) {
    return this.direcciones.actualizar(parametros.cliente_id, parametros.id, entrada);
  }

  @Delete(':id')
  @Permisos('clientes.editar')
  @Auditar({ accion: 'eliminar', entidad_tipo: 'direccion', parametro_id: 'id' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: DireccionRespuestaDto, status: 200 })
  eliminar(@Param() parametros: DireccionIdDto, @Body() entrada: DireccionEliminarDto) {
    return this.direcciones.eliminar(parametros.cliente_id, parametros.id, entrada.version);
  }
}
