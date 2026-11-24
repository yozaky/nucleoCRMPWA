import { Module } from '@nestjs/common';
import { DerechosService } from './derechos.service.js';
import { SuscripcionController } from './suscripcion.controller.js';
import { CapacidadGuard } from './capacidad.guard.js';
import { ContadoresLimite } from './contadores-limite.service.js';
import { LimitesService } from './limites.service.js';
import { CupoUsuariosGratisService } from './cupo-usuarios-gratis.service.js';

@Module({
  controllers: [SuscripcionController],
  providers: [
    DerechosService,
    CapacidadGuard,
    ContadoresLimite,
    LimitesService,
    CupoUsuariosGratisService,
  ],
  exports: [
    DerechosService,
    CapacidadGuard,
    ContadoresLimite,
    LimitesService,
    CupoUsuariosGratisService,
  ],
})
export class PlanesModule {}
