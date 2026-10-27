import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { AvisoNegocioController, AvisoPublicoController } from './aviso-negocio.controller.js';
import { AvisoNegocioService } from './aviso-negocio.service.js';
import { PrivacidadClienteService } from './privacidad-cliente.service.js';
import { PrivacidadClienteController } from './privacidad-cliente.controller.js';
import { ArcoController } from './arco.controller.js';
import { ArcoService } from './arco.service.js';
import { PrivacidadAccesoService } from './privacidad-acceso.service.js';
@Module({
  imports: [AuthModule, PlanesModule],
  controllers: [
    AvisoNegocioController,
    AvisoPublicoController,
    PrivacidadClienteController,
    ArcoController,
  ],
  providers: [AvisoNegocioService, PrivacidadClienteService, ArcoService, PrivacidadAccesoService],
})
export class PrivacidadModule {}
