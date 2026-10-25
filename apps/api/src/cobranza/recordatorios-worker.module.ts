import { Module } from '@nestjs/common';
import { JobsModule } from '../jobs/jobs.module.js';
import { RecordatoriosProcesosModule } from './recordatorios-procesos.module.js';
import { RecordatoriosWorker } from './recordatorios.worker.js';
@Module({ imports: [JobsModule, RecordatoriosProcesosModule], providers: [RecordatoriosWorker] })
export class RecordatoriosWorkerModule {}
