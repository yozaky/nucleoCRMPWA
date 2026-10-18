import { Body, Controller, Get, Header, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import type { Request } from 'express';
import {
  catalogoConsultaSchema,
  impuestosListaRespuestaSchema,
  impuestoCrearSchema,
  impuestoSchema,
  unidadesListaRespuestaSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { CatalogosService } from './catalogos.service.js';
import { datosAuditoria } from '../common/bitacora.service.js';

class CatalogoConsultaDto extends createZodDto(catalogoConsultaSchema) {}
class UnidadesListaDto extends createZodDto(unidadesListaRespuestaSchema) {}
class ImpuestosListaDto extends createZodDto(impuestosListaRespuestaSchema) {}
class ImpuestoCrearDto extends createZodDto(impuestoCrearSchema) {}
class ImpuestoRespuestaDto extends createZodDto(impuestoSchema) {}

@ApiTags('catalogos')
@Permisos('inventario.ver')
@Controller()
export class CatalogosController {
  constructor(private readonly catalogos: CatalogosService) {}

  @Get('unidades')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: UnidadesListaDto, status: 200 })
  unidades(@Query() consulta: CatalogoConsultaDto) {
    return this.catalogos.unidades(consulta);
  }

  @Get('impuestos')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ImpuestosListaDto, status: 200 })
  impuestos(@Query() consulta: CatalogoConsultaDto) {
    return this.catalogos.impuestos(consulta);
  }

  @Post('impuestos')
  @Permisos('inventario.mover')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ImpuestoRespuestaDto, status: 201 })
  crearImpuesto(@Body() entrada: ImpuestoCrearDto, @Req() peticion: Request) {
    return this.catalogos.crearImpuesto(entrada, datosAuditoria(peticion));
  }
}
