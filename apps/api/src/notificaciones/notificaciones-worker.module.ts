import { Module } from '@nestjs/common';
import { JobsModule } from '../jobs/jobs.module.js';
import { NotificacionesProcesosModule } from './notificaciones-procesos.module.js';
import { NotificacionesWorker } from './notificaciones.worker.js';
@Module({ imports: [JobsModule, NotificacionesProcesosModule], providers: [NotificacionesWorker] })
export class NotificacionesWorkerModule {}
