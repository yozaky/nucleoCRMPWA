import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  catalogoConsultaSchema,
  impuestosListaRespuestaSchema,
  unidadesListaRespuestaSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { CatalogosService } from './catalogos.service.js';

class CatalogoConsultaDto extends createZodDto(catalogoConsultaSchema) {}
class UnidadesListaDto extends createZodDto(unidadesListaRespuestaSchema) {}
class ImpuestosListaDto extends createZodDto(impuestosListaRespuestaSchema) {}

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
}
