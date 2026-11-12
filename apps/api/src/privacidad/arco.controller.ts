import { Body, Controller, Get, Header, Param, Post, Patch, Query, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBody } from '@nestjs/swagger';
import { createZodDto, ZodResponse, ZodValidationPipe } from 'nestjs-zod';
import { z } from 'zod';
import type { Request } from 'express';
import {
  arcoCrearSchema,
  arcoConsultaSchema,
  arcoListaSchema,
  arcoDetalleSchema,
  idSchema,
  arcoSeguimientoSchema,
  type ArcoSeguimiento,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { Auditar } from '../common/bitacora.interceptor.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { ArcoService } from './arco.service.js';
class ArcoIdDto extends createZodDto(z.strictObject({ id: idSchema })) {}
class ArcoCrearDto extends createZodDto(arcoCrearSchema) {}
class ArcoConsultaDto extends createZodDto(arcoConsultaSchema) {}
class ArcoListaDto extends createZodDto(arcoListaSchema) {}
class ArcoDetalleDto extends createZodDto(arcoDetalleSchema) {}
// Un esquema de unión no se puede subclasear (la inferencia exige miembros estáticos);
// se renombra la clase para que el esquema OpenAPI tenga nombre único.
const ArcoSeguimientoDto = createZodDto(arcoSeguimientoSchema);
Object.defineProperty(ArcoSeguimientoDto, 'name', { value: 'ArcoSeguimientoDto' });
@ApiTags('privacidad')
@Permisos('privacidad.administrar')
@Controller('privacidad/solicitudes-arco')
export class ArcoController {
  constructor(private readonly arco: ArcoService) {}

  @Patch(':id')
  @ApiBody({ type: ArcoSeguimientoDto })
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    summary:
      'Registrar seguimiento, identidad, revisión de plazo, ampliación única o resolución; sin ejecutar acciones sobre el titular',
  })
  @ZodResponse({ type: ArcoDetalleDto, status: 200 })
  seguir(
    @Param() p: ArcoIdDto,
    @Body(new ZodValidationPipe(ArcoSeguimientoDto)) e: ArcoSeguimiento,
    @Req() r: Request,
  ) {
    return this.arco.seguir(p.id, e, datosAuditoria(r));
  }
  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Consultar solicitudes ARCO de esta empresa' })
  @Auditar({ accion: 'consultar', entidad_tipo: 'solicitud_arco' })
  @ZodResponse({ type: ArcoListaDto, status: 200 })
  listar(@Query() q: ArcoConsultaDto) {
    return this.arco.listar(q);
  }
  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Consultar solicitud e historial privado' })
  @Auditar({ accion: 'consultar', entidad_tipo: 'solicitud_arco', parametro_id: 'id' })
  @ZodResponse({ type: ArcoDetalleDto, status: 200 })
  consultar(@Param() p: ArcoIdDto) {
    return this.arco.consultar(p.id);
  }
  @Post()
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    summary: 'Registrar solicitud con identificador estable para reintentar sin duplicar',
  })
  @ZodResponse({ type: ArcoDetalleDto, status: 201 })
  crear(@Body() e: ArcoCrearDto, @Req() r: Request) {
    return this.arco.crear(e, datosAuditoria(r));
  }
}
