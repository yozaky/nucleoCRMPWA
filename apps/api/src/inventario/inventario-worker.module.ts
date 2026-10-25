import { Module } from '@nestjs/common';
import { JobsModule } from '../jobs/jobs.module.js';
import { DespacharInventarioService } from './despachar-inventario.service.js';
import { VerificarInventarioService } from './verificar-inventario.service.js';
import { InventarioWorker } from './inventario.worker.js';
@Module({
  imports: [JobsModule],
  providers: [DespacharInventarioService, VerificarInventarioService, InventarioWorker],
})
export class InventarioWorkerModule {}
