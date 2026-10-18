import {
  Body,
  Controller,
  Get,
  Header,
  Post,
  Query,
  Req,
  Param,
  Patch,
  Delete,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import type { Request } from 'express';
import { z } from 'zod';
import {
  catalogoConsultaSchema,
  impuestosListaRespuestaSchema,
  impuestoCrearSchema,
  impuestoSchema,
  impuestoDetalleSchema,
  impuestoActualizarSchema,
  impuestoEliminarSchema,
  idSchema,
  unidadesListaRespuestaSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { CatalogosService } from './catalogos.service.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { Auditar } from '../common/bitacora.interceptor.js';

class CatalogoConsultaDto extends createZodDto(catalogoConsultaSchema) {}
class UnidadesListaDto extends createZodDto(unidadesListaRespuestaSchema) {}
class ImpuestosListaDto extends createZodDto(impuestosListaRespuestaSchema) {}
class ImpuestoCrearDto extends createZodDto(impuestoCrearSchema) {}
class ImpuestoRespuestaDto extends createZodDto(impuestoSchema) {}
class ImpuestoDetalleDto extends createZodDto(impuestoDetalleSchema) {}
class ImpuestoIdDto extends createZodDto(z.strictObject({ id: idSchema })) {}
class ImpuestoActualizarDto extends createZodDto(impuestoActualizarSchema) {}
class ImpuestoEliminarDto extends createZodDto(impuestoEliminarSchema) {}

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

  @Get('impuestos/:id')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ImpuestoDetalleDto, status: 200 })
  detalleImpuesto(@Param() parametros: ImpuestoIdDto) {
    return this.catalogos.detalleImpuesto(parametros.id);
  }

  @Patch('impuestos/:id')
  @Permisos('inventario.mover')
  @Auditar({ accion: 'actualizar', entidad_tipo: 'impuesto', parametro_id: 'id' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ImpuestoDetalleDto, status: 200 })
  actualizarImpuesto(@Param() parametros: ImpuestoIdDto, @Body() entrada: ImpuestoActualizarDto) {
    return this.catalogos.actualizarImpuesto(parametros.id, entrada);
  }

  @Delete('impuestos/:id')
  @Permisos('inventario.mover')
  @Auditar({ accion: 'eliminar', entidad_tipo: 'impuesto', parametro_id: 'id' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ImpuestoDetalleDto, status: 200 })
  eliminarImpuesto(@Param() parametros: ImpuestoIdDto, @Body() entrada: ImpuestoEliminarDto) {
    return this.catalogos.eliminarImpuesto(parametros.id, entrada.version);
  }
}
