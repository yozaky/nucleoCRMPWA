import { Module } from '@nestjs/common';
import { JobsModule } from '../jobs/jobs.module.js';
import { ImportacionesModule } from './importaciones.module.js';
import { ImportacionesWorker } from './importaciones.worker.js';

@Module({ imports: [JobsModule, ImportacionesModule], providers: [ImportacionesWorker] })
export class ImportacionesWorkerModule {}
