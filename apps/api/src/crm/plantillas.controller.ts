import { Body, Controller, Get, Header, Param, Patch, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import type { Request } from 'express';
import {
  idSchema,
  plantillaMensajeSchema,
  plantillaCrearSchema,
  plantillaActualizarSchema,
  plantillaRenderSchema,
  plantillaRenderRespuestaSchema,
  plantillasListaSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { Auditar } from '../common/bitacora.interceptor.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { PlantillasService } from './plantillas.service.js';
class IdPlantillaDto extends createZodDto(z.strictObject({ id: idSchema })) {}
class PlantillaDto extends createZodDto(plantillaMensajeSchema) {}
class CrearPlantillaDto extends createZodDto(plantillaCrearSchema) {}
class ActualizarPlantillaDto extends createZodDto(plantillaActualizarSchema) {}
class RenderPlantillaDto extends createZodDto(plantillaRenderSchema) {}
class RenderRespuestaDto extends createZodDto(plantillaRenderRespuestaSchema) {}
class ListaPlantillasDto extends createZodDto(plantillasListaSchema) {}
@ApiTags('crm')
@Permisos('clientes.ver', 'clientes.editar')
@RequiereCapacidad('crm', 'crm_avanzado')
@Controller('plantillas-mensaje')
export class PlantillasController {
  constructor(private readonly plantillas: PlantillasService) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ListaPlantillasDto, status: 200 })
  listar() {
    return this.plantillas.listar();
  }
  @Post()
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: PlantillaDto, status: 201 })
  crear(@Body() e: CrearPlantillaDto, @Req() r: Request) {
    return this.plantillas.crear(e, datosAuditoria(r));
  }
  @Patch(':id')
  @Auditar({ accion: 'actualizar', entidad_tipo: 'plantilla_mensaje', parametro_id: 'id' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: PlantillaDto, status: 200 })
  actualizar(@Param() p: IdPlantillaDto, @Body() e: ActualizarPlantillaDto) {
    return this.plantillas.actualizar(p.id, e);
  }
  @Post(':id/render')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: RenderRespuestaDto, status: 200 })
  render(@Param() p: IdPlantillaDto, @Body() e: RenderPlantillaDto) {
    return this.plantillas.render(p.id, e.cliente_id);
  }
}
