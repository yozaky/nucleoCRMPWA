import { Body, Controller, Get, Header, HttpCode, Post, Query, Req } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  syncBootstrapRespuestaSchema,
  syncConsultaSchema,
  syncPullRespuestaSchema,
  syncPushEntradaSchema,
  syncPushRespuestaSchema,
} from 'shared';
import { Autenticado } from '../auth/jwt-auth.guard.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { SESION_TOKEN_ID, type PeticionConSesion } from '../common/tenant-context.js';
import { SyncService } from './sync.service.js';
import { SyncLecturaService } from './sync-lectura.service.js';

class SyncPushEntradaDto extends createZodDto(syncPushEntradaSchema) {}
class SyncPushRespuestaDto extends createZodDto(syncPushRespuestaSchema) {}
class SyncConsultaDto extends createZodDto(syncConsultaSchema) {}
class SyncBootstrapRespuestaDto extends createZodDto(syncBootstrapRespuestaSchema) {}
class SyncPullRespuestaDto extends createZodDto(syncPullRespuestaSchema) {}

@ApiTags('sync')
@Autenticado()
@Controller('sync')
export class SyncController {
  constructor(
    private readonly sync: SyncService,
    private readonly lectura: SyncLecturaService,
  ) {}

  @Get('bootstrap')
  @ApiOperation({
    summary: 'Descargar los datos autorizados del dispositivo',
    description:
      'Incluye pagos como recibos completos con aplicaciones históricas y sin claves internas. Descarga los últimos 90 días y pagos aplicados con saldo a favor, dentro de los clientes seleccionados por plan y alcance.',
  })
  @Header('Cache-Control', 'no-store')
  @ApiHeader({ name: 'X-App-Version', description: 'Versión estable de la aplicación.' })
  @ZodResponse({ type: SyncBootstrapRespuestaDto, status: 200 })
  bootstrap(@Query() consulta: SyncConsultaDto) {
    return this.lectura.descargar('bootstrap', consulta);
  }

  @Get('pull')
  @ApiOperation({
    summary: 'Descargar cambios posteriores al checkpoint',
    description:
      'Los pagos incluyen cancelaciones y aplicaciones históricas. Las bajas por privacidad o salida de la ventana llegan sin datos; las marcas conservan microsegundos. Un cambio del contexto exige rehacer bootstrap.',
  })
  @Header('Cache-Control', 'no-store')
  @ApiHeader({ name: 'X-App-Version', description: 'Versión estable de la aplicación.' })
  @ZodResponse({ type: SyncPullRespuestaDto, status: 200 })
  pull(@Query() consulta: SyncConsultaDto) {
    return this.lectura.descargar('pull', consulta);
  }

  // Cada manejador exige permisos/capacidades: un lote puede contener varios dominios.
  @Post('push')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiHeader({ name: 'X-App-Version', description: 'Versión estable de la aplicación.' })
  @ZodResponse({ type: SyncPushRespuestaDto, status: 200 })
  push(@Body() entrada: SyncPushEntradaDto, @Req() peticion: PeticionConSesion) {
    return this.sync.push(entrada.operaciones, peticion[SESION_TOKEN_ID], datosAuditoria(peticion));
  }
}
