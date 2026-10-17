import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DerechosService } from './derechos.service.js';
import { SuscripcionController } from './suscripcion.controller.js';

@Module({
  imports: [AuthModule],
  controllers: [SuscripcionController],
  providers: [DerechosService],
  exports: [DerechosService],
})
export class PlanesModule {}
