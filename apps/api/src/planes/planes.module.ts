import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DerechosService } from './derechos.service.js';
import { SuscripcionController } from './suscripcion.controller.js';
import { CapacidadGuard } from './capacidad.guard.js';
import { ContadoresLimite } from './contadores-limite.service.js';
import { LimitesService } from './limites.service.js';

@Module({
  imports: [AuthModule],
  controllers: [SuscripcionController],
  providers: [DerechosService, CapacidadGuard, ContadoresLimite, LimitesService],
  exports: [DerechosService, CapacidadGuard, ContadoresLimite, LimitesService],
})
export class PlanesModule {}
