import { Module } from '@nestjs/common';
import { Controller, Get, Header } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { pushConfiguracionSchema } from 'shared';
import { Autenticado } from '../auth/jwt-auth.guard.js';
import { AdaptadoresPush, TransportePush } from './transporte-push.js';
class ConfiguracionDto extends createZodDto(pushConfiguracionSchema) {}
@ApiTags('notificaciones')
@Autenticado()
@Controller('push')
export class PushController {
  constructor(private readonly adaptadores: AdaptadoresPush) {}
  @Get('configuracion')
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: ConfiguracionDto, status: 200 })
  configuracion() {
    return pushConfiguracionSchema.parse({
      webpush_disponible: this.adaptadores.disponible('webpush'),
      clave_publica: this.adaptadores.clavePublica(),
      fcm_disponible: this.adaptadores.disponible('fcm'),
    });
  }
}
@Module({
  controllers: [PushController],
  providers: [AdaptadoresPush, { provide: TransportePush, useExisting: AdaptadoresPush }],
  exports: [TransportePush],
})
export class PushModule {}
