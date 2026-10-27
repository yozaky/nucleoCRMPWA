import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { AvisoNegocioController, AvisoPublicoController } from './aviso-negocio.controller.js';
import { AvisoNegocioService } from './aviso-negocio.service.js';
import { PrivacidadClienteService } from './privacidad-cliente.service.js';
import { PrivacidadClienteController } from './privacidad-cliente.controller.js';
@Module({
  imports: [AuthModule, PlanesModule],
  controllers: [AvisoNegocioController, AvisoPublicoController, PrivacidadClienteController],
  providers: [AvisoNegocioService, PrivacidadClienteService],
})
export class PrivacidadModule {}
