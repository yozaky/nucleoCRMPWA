import { Body, Controller, Get, Header, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import type { Request } from 'express';
import {
  idSchema,
  tareaSchema,
  tareaCrearEntradaSchema,
  tareaActualizarEntradaSchema,
  tareaCompletarSchema,
  tareasConsultaSchema,
  tareasListaSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { Auditar } from '../common/bitacora.interceptor.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { TareasService } from './tareas.service.js';
class IdTareaDto extends createZodDto(z.strictObject({ id: idSchema })) {}
class TareaDto extends createZodDto(tareaSchema) {}
class CrearTareaDto extends createZodDto(tareaCrearEntradaSchema) {}
class ActualizarTareaDto extends createZodDto(tareaActualizarEntradaSchema) {}
class CompletarTareaDto extends createZodDto(tareaCompletarSchema) {}
class ConsultarTareasDto extends createZodDto(tareasConsultaSchema) {}
class ListaTareasDto extends createZodDto(tareasListaSchema) {}
@ApiTags('crm')
@Permisos('crm.tareas')
@RequiereCapacidad('crm', 'crm_avanzado')
@Controller('tareas')
export class TareasController {
  constructor(private readonly tareas: TareasService) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ListaTareasDto, status: 200 })
  listar(@Query() c: ConsultarTareasDto) {
    return this.tareas.listar(c);
  }
  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: TareaDto, status: 200 })
  consultar(@Param() p: IdTareaDto) {
    return this.tareas.consultar(p.id);
  }
  @Post()
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: TareaDto, status: 201 })
  crear(@Body() e: CrearTareaDto, @Req() r: Request) {
    return this.tareas.crear(e, datosAuditoria(r));
  }
  @Patch(':id')
  @Auditar({ accion: 'actualizar', entidad_tipo: 'tarea', parametro_id: 'id' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: TareaDto, status: 200 })
  actualizar(@Param() p: IdTareaDto, @Body() e: ActualizarTareaDto) {
    return this.tareas.actualizar(p.id, e);
  }
  @Post(':id/completar')
  @Auditar({ accion: 'actualizar', entidad_tipo: 'tarea', parametro_id: 'id' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: TareaDto, status: 200 })
  completar(@Param() p: IdTareaDto, @Body() e: CompletarTareaDto) {
    return this.tareas.completar(p.id, e.version);
  }
}
