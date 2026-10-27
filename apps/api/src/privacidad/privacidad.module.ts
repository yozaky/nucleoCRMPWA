import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { AvisoNegocioController, AvisoPublicoController } from './aviso-negocio.controller.js';
import { AvisoNegocioService } from './aviso-negocio.service.js';
@Module({
  imports: [AuthModule, PlanesModule],
  controllers: [AvisoNegocioController, AvisoPublicoController],
  providers: [AvisoNegocioService],
})
export class PrivacidadModule {}
