import { Module } from '@nestjs/common';
import { JobsModule } from '../jobs/jobs.module.js';
import { DespacharVencimientosService } from './despachar-vencimientos.service.js';
import { VencerCotizacionesService } from './vencer-cotizaciones.service.js';
import { VencimientoWorker } from './vencimiento.worker.js';

@Module({
  imports: [JobsModule],
  providers: [DespacharVencimientosService, VencerCotizacionesService, VencimientoWorker],
})
export class VencimientoWorkerModule {}
