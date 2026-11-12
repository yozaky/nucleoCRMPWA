import { Body, Controller, Get, Header, Param, Post, Put, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import type { Request } from 'express';
import {
  idSchema,
  conservacionEntradaSchema,
  conservacionCancelarSchema,
  conservacionRespuestaSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { Auditar } from '../common/bitacora.interceptor.js';
import { ConservacionService } from './conservacion.service.js';
class ConservacionIdDto extends createZodDto(z.strictObject({ id: idSchema })) {}
class EntradaDto extends createZodDto(conservacionEntradaSchema) {}
class CancelarDto extends createZodDto(conservacionCancelarSchema) {}
class RespuestaDto extends createZodDto(conservacionRespuestaSchema) {}
@ApiTags('privacidad')
@Controller('clientes/:id/privacidad/conservacion')
@Permisos('privacidad.administrar', 'clientes.ver')
export class ConservacionController {
  constructor(private readonly servicio: ConservacionService) {}
  @Get()
  @Header('Cache-Control', 'private, no-store')
  @Auditar({ accion: 'consultar', entidad_tipo: 'cliente_conservacion', parametro_id: 'id' })
  @ZodResponse({ type: RespuestaDto, status: 200 })
  consultar(@Param() p: ConservacionIdDto) {
    return this.servicio.consultar(p.id);
  }
  @Put()
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: RespuestaDto, status: 200 })
  programar(@Param() p: ConservacionIdDto, @Body() e: EntradaDto, @Req() r: Request) {
    return this.servicio.programar(p.id, e, datosAuditoria(r));
  }
  @Post('cancelar')
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: RespuestaDto, status: 200 })
  cancelar(@Param() p: ConservacionIdDto, @Body() e: CancelarDto, @Req() r: Request) {
    return this.servicio.cancelar(p.id, e.version, datosAuditoria(r));
  }
}
