import { Body, Controller, Get, Header, Param, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import type { Request } from 'express';
import {
  actividadCrearSchema,
  actividadSchema,
  idSchema,
  lineaTiempoConsultaSchema,
  lineaTiempoRespuestaSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { ActividadesService } from './actividades.service.js';
class ClienteActividadDto extends createZodDto(z.strictObject({ cliente_id: idSchema })) {}
class CrearActividadDto extends createZodDto(actividadCrearSchema) {}
class ActividadDto extends createZodDto(actividadSchema) {}
class ConsultaTiempoDto extends createZodDto(lineaTiempoConsultaSchema) {}
class TiempoDto extends createZodDto(lineaTiempoRespuestaSchema) {}
@ApiTags('crm')
@Permisos('clientes.ver')
@RequiereCapacidad('crm')
@Controller('clientes/:cliente_id')
export class ActividadesController {
  constructor(private readonly actividades: ActividadesService) {}
  @Get('linea-de-tiempo')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: TiempoDto, status: 200 })
  listar(@Param() p: ClienteActividadDto, @Query() c: ConsultaTiempoDto) {
    return this.actividades.listar(p.cliente_id, c);
  }
  @Post('actividades')
  @Permisos('clientes.editar')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ActividadDto, status: 201 })
  crear(@Param() p: ClienteActividadDto, @Body() e: CrearActividadDto, @Req() r: Request) {
    return this.actividades.crear(p.cliente_id, e, datosAuditoria(r));
  }
}
