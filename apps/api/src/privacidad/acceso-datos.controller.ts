import { Body, Controller, Header, Param, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import type { Request } from 'express';
import { accesoDatosEntradaSchema, accesoDatosRespuestaSchema, idSchema } from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { AccesoDatosService } from './acceso-datos.service.js';
class AccesoDatosIdDto extends createZodDto(z.strictObject({ id: idSchema })) {}
class AccesoDatosEntradaDto extends createZodDto(accesoDatosEntradaSchema) {}
class AccesoDatosRespuestaDto extends createZodDto(accesoDatosRespuestaSchema) {}
@ApiTags('privacidad')
@Permisos('datos.exportar', 'clientes.ver')
@Controller('clientes/:id/exportar-datos')
export class AccesoDatosController {
  constructor(private readonly datos: AccesoDatosService) {}
  @Post()
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    summary:
      'Exportar proyección privada del cliente; requiere dueño, solicitud de acceso e identidad declarada. Incluye exclusiones para revisión manual.',
  })
  @ZodResponse({ type: AccesoDatosRespuestaDto, status: 200 })
  exportar(@Param() p: AccesoDatosIdDto, @Body() e: AccesoDatosEntradaDto, @Req() r: Request) {
    return this.datos.consultar(p.id, e, datosAuditoria(r));
  }
}
