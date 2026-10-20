import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Req,
  UploadedFile,
  Query,
} from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiProduces, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  idSchema,
  importacionCargaSchema,
  importacionSchema,
  importacionReporteConsultaSchema,
  importacionReporteRespuestaSchema,
  importacionVistaPreviaSchema,
  importacionAplicarSchema,
  importacionPlantillaParametrosSchema,
  importacionColumnasRespuestaSchema,
} from 'shared';
import { z } from 'zod';
import { Permisos } from '../auth/permisos.guard.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { ImportacionMultipart } from './importacion-multipart.interceptor.js';
import { ImportacionesService } from './importaciones.service.js';
import { ImportacionReporteService } from './importacion-reporte.service.js';
import { Auditar } from '../common/bitacora.interceptor.js';
import { AplicarImportacionService } from './aplicar-importacion.service.js';

class ImportacionCargaDto extends createZodDto(importacionCargaSchema) {}
class ImportacionRespuestaDto extends createZodDto(importacionSchema) {}
class ImportacionColumnasDto extends createZodDto(importacionColumnasRespuestaSchema) {}
class ImportacionTipoDto extends createZodDto(importacionPlantillaParametrosSchema) {}
class ImportacionIdDto extends createZodDto(z.strictObject({ id: idSchema })) {}
class ImportacionReporteConsultaDto extends createZodDto(importacionReporteConsultaSchema) {}
class ImportacionReporteRespuestaDto extends createZodDto(importacionReporteRespuestaSchema) {}
class ImportacionVistaPreviaDto extends createZodDto(importacionVistaPreviaSchema) {}
class ImportacionAplicarDto extends createZodDto(importacionAplicarSchema) {}
class ImportacionPlantillaParametrosDto extends createZodDto(
  importacionPlantillaParametrosSchema,
) {}

@ApiTags('importaciones')
@Permisos('importar.ejecutar')
@RequiereCapacidad('importar_excel')
@Controller('importaciones')
export class ImportacionesController {
  constructor(
    private readonly importaciones: ImportacionesService,
    private readonly reportes: ImportacionReporteService,
    private readonly aplicacion: AplicarImportacionService,
  ) {}
  @Post('columnas')
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @ImportacionMultipart()
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['tipo', 'archivo'],
      properties: {
        tipo: { type: 'string', enum: ['clientes', 'productos'] },
        archivo: {
          type: 'string',
          format: 'binary',
          description: 'CSV UTF-8 o xlsx de hasta 5 MiB; solo se devuelven encabezados y conteo.',
        },
      },
    },
  })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ImportacionColumnasDto, status: 200 })
  columnas(
    @Body() entrada: ImportacionTipoDto,
    @UploadedFile() archivo: { buffer: Buffer } | undefined,
  ) {
    return this.importaciones.columnas(entrada.tipo, archivo?.buffer);
  }

  @Post()
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @ImportacionMultipart()
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['tipo', 'mapeo_columnas', 'archivo'],
      properties: {
        tipo: { type: 'string', enum: ['clientes', 'productos'] },
        mapeo_columnas: {
          type: 'string',
          maxLength: 32_768,
          description:
            'Objeto JSON de cabecera a campo; cada destino se asigna una vez. Incluye nombre y, en productos, precio_venta.',
          example: '{"Nombre":"nombre","Correo":"correo"}',
        },
        archivo: {
          type: 'string',
          format: 'binary',
          description:
            'CSV UTF-8 o xlsx de hasta 5 MiB. Se comprueba el contenido real, sin confiar en el nombre ni el MIME declarado.',
        },
      },
    },
  })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ImportacionRespuestaDto, status: 201 })
  cargar(
    @Body() entrada: ImportacionCargaDto,
    @UploadedFile() archivo: { buffer: Buffer } | undefined,
    @Req() peticion: Request,
  ) {
    return this.importaciones.cargar(entrada, archivo?.buffer, datosAuditoria(peticion));
  }

  @Get('plantillas/:tipo')
  @Header('Cache-Control', 'no-store')
  @ApiProduces('text/csv')
  @ApiResponse({
    status: 200,
    content: { 'text/csv': { schema: { type: 'string', format: 'binary' } } },
    description:
      'CSV UTF-8 con BOM y ejemplo sintético. Solo incluye columnas permitidas por los derechos vigentes; las cabeceras corresponden a los campos del mapeo.',
  })
  plantilla(@Param() parametros: ImportacionPlantillaParametrosDto) {
    return this.importaciones.plantilla(parametros.tipo);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ImportacionRespuestaDto, status: 200 })
  consultar(@Param() parametros: ImportacionIdDto) {
    return this.importaciones.consultar(parametros.id);
  }

  @Get(':id/reporte')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ImportacionReporteRespuestaDto, status: 200 })
  reporte(@Param() parametros: ImportacionIdDto, @Query() consulta: ImportacionReporteConsultaDto) {
    return this.reportes.reporte(parametros.id, consulta);
  }

  @Get(':id/vista-previa')
  @Header('Cache-Control', 'no-store')
  @Auditar({ accion: 'consultar', entidad_tipo: 'importacion', parametro_id: 'id' })
  @ZodResponse({ type: ImportacionVistaPreviaDto, status: 200 })
  vistaPrevia(@Param() parametros: ImportacionIdDto) {
    return this.reportes.vistaPrevia(parametros.id);
  }

  @Post(':id/aplicar')
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ImportacionRespuestaDto, status: 200 })
  aplicar(
    @Param() parametros: ImportacionIdDto,
    @Body() entrada: ImportacionAplicarDto,
    @Req() peticion: Request,
  ) {
    return this.aplicacion.aplicar(parametros.id, entrada.version, datosAuditoria(peticion));
  }
}
