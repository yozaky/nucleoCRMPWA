import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { JobsModule } from '../jobs/jobs.module.js';
import { PushModule } from './push.module.js';
import { EntregarAvisosService } from './entregar-avisos.service.js';
import { DespacharPushService } from './despachar-push.service.js';
@Module({
  imports: [AuthModule, PlanesModule, JobsModule, PushModule],
  providers: [EntregarAvisosService, DespacharPushService],
  exports: [EntregarAvisosService, DespacharPushService],
})
export class NotificacionesProcesosModule {}
