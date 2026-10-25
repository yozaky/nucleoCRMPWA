import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { existenciasConsultaSchema, existenciasListaSchema } from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { InventarioConsultaService } from './inventario-consulta.service.js';
class ExistenciasConsultaDto extends createZodDto(existenciasConsultaSchema) {}
class ExistenciasListaDto extends createZodDto(existenciasListaSchema) {}
@ApiTags('inventario')
@Controller('inventario')
@Permisos('inventario.ver')
@RequiereCapacidad('inventario')
export class InventarioController {
  constructor(private readonly consulta: InventarioConsultaService) {}
  @Get('alertas')
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: ExistenciasListaDto, status: 200 })
  alertas(@Query() q: ExistenciasConsultaDto) {
    return this.consulta.existencias(q, true);
  }
  @Get('existencias')
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: ExistenciasListaDto, status: 200 })
  existencias(@Query() q: ExistenciasConsultaDto) {
    return this.consulta.existencias(q);
  }
}
