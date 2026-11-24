import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Query,
  Req,
  StreamableFile,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { ZodResponse } from 'nestjs-zod';
import { Permisos } from '../auth/permisos.guard.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import {
  ExportacionCrearDto,
  ExportacionIdDto,
  ExportacionRespuestaDto,
  HistorialNegocioConsultaDto,
  HistorialNegocioRespuestaDto,
} from './exportaciones.dto.js';
import { ExportacionesService } from './exportaciones.service.js';

@ApiTags('exportaciones')
@Permisos('datos.exportar')
@Controller('exportaciones')
export class ExportacionesController {
  constructor(private readonly exportaciones: ExportacionesService) {}

  @Post()
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Crear una exportación de datos de la empresa o cliente' })
  @ZodResponse({ type: ExportacionRespuestaDto, status: 201 })
  crear(@Body() entrada: ExportacionCrearDto, @Req() peticion: Request) {
    return this.exportaciones.crear(entrada, datosAuditoria(peticion));
  }

  @Get('historial')
  @Permisos('plan.administrar')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Consultar el historial de datos de la empresa en solo lectura' })
  @ZodResponse({ type: HistorialNegocioRespuestaDto, status: 200 })
  historial(@Query() consulta: HistorialNegocioConsultaDto) {
    return this.exportaciones.historial(consulta);
  }

  @Get(':id/descarga')
  @Header('Cache-Control', 'private, no-store')
  @Header('Pragma', 'no-cache')
  @ApiOperation({ summary: 'Descargar el archivo generado de la exportación' })
  @ApiProduces('application/json')
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  async descargar(@Param() param: ExportacionIdDto) {
    const res = await this.exportaciones.descargar(param.id);
    return new StreamableFile(res.contenido, {
      type: res.mime,
      disposition: `attachment; filename="${res.nombre}"`,
      length: res.contenido.length,
    });
  }

  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Consultar el estado de una exportación' })
  @ZodResponse({ type: ExportacionRespuestaDto, status: 200 })
  consultar(@Param() param: ExportacionIdDto) {
    return this.exportaciones.consultar(param.id);
  }
}
