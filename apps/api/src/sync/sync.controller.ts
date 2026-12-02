import { Body, Controller, Get, Header, HttpCode, Post, Query, Req, Res } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  syncBootstrapRespuestaSchema,
  syncConsultaSchema,
  syncPullRespuestaSchema,
  syncPushEntradaSchema,
  syncPushRespuestaSchema,
} from 'shared';
import { Autenticado } from '../auth/jwt-auth.guard.js';
import { TransaccionLenta } from '../common/transaccion-lenta.decorator.js';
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

  @TransaccionLenta()
  @Get('bootstrap')
  @ApiOperation({
    summary: 'Descargar los datos autorizados del dispositivo',
    description:
      'Devuelve hasta 25 cambios por página. Incluye pagos como recibos completos con aplicaciones históricas y sin claves internas. Descarga los últimos 90 días y pagos aplicados con saldo a favor, dentro de los clientes seleccionados por plan y alcance.',
  })
  @Header('Cache-Control', 'no-store')
  @ApiHeader({ name: 'X-App-Version', description: 'Versión estable de la aplicación.' })
  @ZodResponse({ type: SyncBootstrapRespuestaDto, status: 200 })
  bootstrap(@Query() consulta: SyncConsultaDto, @Res({ passthrough: true }) respuesta: Response) {
    return this.lectura.descargar('bootstrap', consulta, (avance) =>
      respuesta.setHeader('X-Sync-Progreso', avance.toFixed(6)),
    );
  }

  @TransaccionLenta()
  @Get('pull')
  @ApiOperation({
    summary: 'Descargar cambios posteriores al checkpoint',
    description:
      'Devuelve hasta 25 cambios por página. Los pagos incluyen cancelaciones y aplicaciones históricas. Las bajas por privacidad o salida de la ventana llegan sin datos; las marcas conservan microsegundos. Un cambio del contexto exige rehacer bootstrap.',
  })
  @Header('Cache-Control', 'no-store')
  @ApiHeader({ name: 'X-App-Version', description: 'Versión estable de la aplicación.' })
  @ZodResponse({ type: SyncPullRespuestaDto, status: 200 })
  pull(@Query() consulta: SyncConsultaDto, @Res({ passthrough: true }) respuesta: Response) {
    return this.lectura.descargar('pull', consulta, (avance) =>
      respuesta.setHeader('X-Sync-Progreso', avance.toFixed(6)),
    );
  }

  // Cada manejador exige permisos/capacidades: un lote puede contener varios dominios.
  @TransaccionLenta()
  @Post('push')
  @ApiOperation({
    summary: 'Confirmar operaciones capturadas en el dispositivo',
    description:
      'Nota admite nota_venta.emitir con datos vacío y base_version conocida, después de confirmar su borrador. Pago admite pago.registrar con datos.captura y base_version nula, y pago.cancelar con motivo_cancelacion y versión conocida. entidad_id conserva el UUID local; op_id y captura son inmutables. El servidor calcula stock y saldos y devuelve copias completas sin claves privadas. Las repeticiones revalidan permisos.',
  })
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiHeader({ name: 'X-App-Version', description: 'Versión estable de la aplicación.' })
  @ZodResponse({ type: SyncPushRespuestaDto, status: 200 })
  push(@Body() entrada: SyncPushEntradaDto, @Req() peticion: PeticionConSesion) {
    return this.sync.push(entrada.operaciones, peticion[SESION_TOKEN_ID], datosAuditoria(peticion));
  }
}
