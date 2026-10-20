import { Body, Controller, Get, Header, Patch } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { etapasActualizarSchema, etapasRespuestaSchema } from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { Auditar } from '../common/bitacora.interceptor.js';
import { PipelineService } from './pipeline.service.js';
class EtapasDto extends createZodDto(etapasRespuestaSchema) {}
class EtapasActualizarDto extends createZodDto(etapasActualizarSchema) {}
@ApiTags('crm')
@Permisos('crm.oportunidades')
@RequiereCapacidad('crm', 'crm_avanzado')
@Controller('pipeline/etapas')
export class PipelineController {
  constructor(private readonly pipeline: PipelineService) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: EtapasDto, status: 200 })
  listar() {
    return this.pipeline.listar();
  }
  @Patch()
  @Auditar({ accion: 'actualizar', entidad_tipo: 'pipeline_etapa' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: EtapasDto, status: 200 })
  actualizar(@Body() entrada: EtapasActualizarDto) {
    return this.pipeline.actualizar(entrada);
  }
}
