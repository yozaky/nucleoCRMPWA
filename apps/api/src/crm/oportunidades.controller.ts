import { Body, Controller, Get, Header, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import type { Request } from 'express';
import {
  idSchema,
  oportunidadSchema,
  oportunidadCrearEntradaSchema,
  oportunidadActualizarEntradaSchema,
  oportunidadesConsultaSchema,
  oportunidadesListaSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { Auditar } from '../common/bitacora.interceptor.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { OportunidadesService } from './oportunidades.service.js';
import { oportunidadMoverSchema } from 'shared';
class MoverOportunidadDto extends createZodDto(oportunidadMoverSchema) {}
class IdOportunidadDto extends createZodDto(z.strictObject({ id: idSchema })) {}
class OportunidadDto extends createZodDto(oportunidadSchema) {}
class CrearOportunidadDto extends createZodDto(oportunidadCrearEntradaSchema) {}
class ActualizarOportunidadDto extends createZodDto(oportunidadActualizarEntradaSchema) {}
class ConsultarOportunidadesDto extends createZodDto(oportunidadesConsultaSchema) {}
class ListaOportunidadesDto extends createZodDto(oportunidadesListaSchema) {}
@ApiTags('crm')
@Permisos('crm.oportunidades')
@RequiereCapacidad('crm', 'crm_avanzado')
@Controller('oportunidades')
export class OportunidadesController {
  constructor(private readonly oportunidades: OportunidadesService) {}
  @Post(':id/mover')
  @Auditar({ accion: 'actualizar', entidad_tipo: 'oportunidad', parametro_id: 'id' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: OportunidadDto, status: 200 })
  mover(@Param() p: IdOportunidadDto, @Body() e: MoverOportunidadDto) {
    return this.oportunidades.mover(p.id, e);
  }
  @Get()
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ListaOportunidadesDto, status: 200 })
  listar(@Query() consulta: ConsultarOportunidadesDto) {
    return this.oportunidades.listar(consulta);
  }
  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: OportunidadDto, status: 200 })
  consultar(@Param() p: IdOportunidadDto) {
    return this.oportunidades.consultar(p.id);
  }
  @Post()
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: OportunidadDto, status: 201 })
  crear(@Body() e: CrearOportunidadDto, @Req() req: Request) {
    return this.oportunidades.crear(e, datosAuditoria(req));
  }
  @Patch(':id')
  @Auditar({ accion: 'actualizar', entidad_tipo: 'oportunidad', parametro_id: 'id' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: OportunidadDto, status: 200 })
  actualizar(@Param() p: IdOportunidadDto, @Body() e: ActualizarOportunidadDto) {
    return this.oportunidades.actualizar(p.id, e);
  }
}
