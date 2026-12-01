import { Module } from '@nestjs/common';
import { JobsModule } from '../jobs/jobs.module.js';
import { FacturacionModule } from './facturacion.module.js';
import { FacturacionWorker } from './facturacion.worker.js';

@Module({
  imports: [FacturacionModule, JobsModule],
  providers: [FacturacionWorker],
})
export class FacturacionWorkerModule {}
