import { Body, Controller, Get, Header, Param, Post, Patch, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import type { Request } from 'express';
import {
  idSchema,
  incidenteCrearSchema,
  incidenteActualizarSchema,
  incidenteDetalleSchema,
  incidenteListaSchema,
  incidenteConsultaSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { Auditar } from '../common/bitacora.interceptor.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { IncidentesService } from './incidentes.service.js';
class IncidenteIdDto extends createZodDto(z.strictObject({ id: idSchema })) {}
class CrearDto extends createZodDto(incidenteCrearSchema) {}
class ActualizarDto extends createZodDto(incidenteActualizarSchema) {}
class IncidenteConsultaDto extends createZodDto(incidenteConsultaSchema) {}
class IncidenteListaDto extends createZodDto(incidenteListaSchema) {}
class DetalleDto extends createZodDto(incidenteDetalleSchema) {}
@ApiTags('privacidad')
@Permisos('privacidad.administrar')
@Controller('privacidad/incidentes')
export class IncidentesController {
  constructor(private readonly servicio: IncidentesService) {}
  @Get()
  @Header('Cache-Control', 'private, no-store')
  @Auditar({ accion: 'consultar', entidad_tipo: 'incidente_seguridad' })
  @ZodResponse({ type: IncidenteListaDto, status: 200 })
  listar(@Query() q: IncidenteConsultaDto) {
    return this.servicio.listar(q);
  }
  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  @Auditar({ accion: 'consultar', entidad_tipo: 'incidente_seguridad', parametro_id: 'id' })
  @ZodResponse({ type: DetalleDto, status: 200 })
  consultar(@Param() p: IncidenteIdDto) {
    return this.servicio.consultar(p.id);
  }
  @Post()
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: DetalleDto, status: 201 })
  crear(@Body() e: CrearDto, @Req() r: Request) {
    return this.servicio.crear(e, datosAuditoria(r));
  }
  @Patch(':id')
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: DetalleDto, status: 200 })
  actualizar(@Param() p: IncidenteIdDto, @Body() e: ActualizarDto, @Req() r: Request) {
    return this.servicio.actualizar(p.id, e, datosAuditoria(r));
  }
}
