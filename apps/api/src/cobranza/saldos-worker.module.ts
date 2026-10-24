import { Module } from '@nestjs/common';
import { JobsModule } from '../jobs/jobs.module.js';
import { DespacharSaldosService } from './despachar-saldos.service.js';
import { VerificarSaldosService } from './verificar-saldos.service.js';
import { SaldosWorker } from './saldos.worker.js';

@Module({
  imports: [JobsModule],
  providers: [DespacharSaldosService, VerificarSaldosService, SaldosWorker],
})
export class SaldosWorkerModule {}
