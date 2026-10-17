import { Body, Controller, Header, HttpCode, Post, Req } from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { syncPushEntradaSchema, syncPushRespuestaSchema } from 'shared';
import { Autenticado } from '../auth/jwt-auth.guard.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { SESION_TOKEN_ID, type PeticionConSesion } from '../common/tenant-context.js';
import { SyncService } from './sync.service.js';

class SyncPushEntradaDto extends createZodDto(syncPushEntradaSchema) {}
class SyncPushRespuestaDto extends createZodDto(syncPushRespuestaSchema) {}

@ApiTags('sync')
@Autenticado()
@Controller('sync')
export class SyncController {
  constructor(private readonly sync: SyncService) {}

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
