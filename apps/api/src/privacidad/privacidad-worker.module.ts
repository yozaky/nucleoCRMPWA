import { Module, Injectable, type OnModuleInit } from '@nestjs/common';
import { JobsModule } from '../jobs/jobs.module.js';
import { ColaJobsService } from '../jobs/cola-jobs.service.js';
import { AnonimizarClienteService, COLA_ANONIMIZAR } from './anonimizar-cliente.service.js';
@Injectable()
class PrivacidadWorker implements OnModuleInit {
  constructor(
    private readonly colas: ColaJobsService,
    private readonly servicio: AnonimizarClienteService,
  ) {}
  async onModuleInit() {
    const cola = await this.colas.obtener(true);
    await cola.work<unknown>(
      COLA_ANONIMIZAR,
      { batchSize: 1, pollingIntervalSeconds: 2 },
      async (trabajos) => {
        try {
          for (const trabajo of trabajos) await this.servicio.procesar(trabajo.data);
        } catch {
          throw Error('No se pudo completar la conservación programada. Se reintentará.');
        }
      },
    );
  }
}
@Module({ imports: [JobsModule], providers: [AnonimizarClienteService, PrivacidadWorker] })
export class PrivacidadWorkerModule {}
