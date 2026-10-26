import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { AvisosController } from './avisos.controller.js';
import { AvisosService } from './avisos.service.js';
import { DispositivosController } from './dispositivos.controller.js';
import { DispositivosService } from './dispositivos.service.js';
import { PushModule } from './push.module.js';
import { NotificacionesProcesosModule } from './notificaciones-procesos.module.js';
@Module({
  imports: [AuthModule, PlanesModule, PushModule, NotificacionesProcesosModule],
  controllers: [AvisosController, DispositivosController],
  providers: [AvisosService, DispositivosService],
})
export class NotificacionesModule {}
