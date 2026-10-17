import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DerechosService } from './derechos.service.js';
import { SuscripcionController } from './suscripcion.controller.js';
import { CapacidadGuard } from './capacidad.guard.js';

@Module({
  imports: [AuthModule],
  controllers: [SuscripcionController],
  providers: [DerechosService, CapacidadGuard],
  exports: [DerechosService, CapacidadGuard],
})
export class PlanesModule {}
