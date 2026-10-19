import { Injectable, type OnModuleInit } from '@nestjs/common';
import { ColaJobsService, COLA_VALIDAR_IMPORTACION } from '../jobs/cola-jobs.service.js';
import { ValidarImportacionService } from './validar-importacion.service.js';

@Injectable()
export class ImportacionesWorker implements OnModuleInit {
  constructor(
    private readonly cola: ColaJobsService,
    private readonly validador: ValidarImportacionService,
  ) {}

  async onModuleInit(): Promise<void> {
    const cola = await this.cola.obtener(true);
    await cola.work<
      unknown,
      void,
      { includeMetadata: true; batchSize: number; pollingIntervalSeconds: number }
    >(
      COLA_VALIDAR_IMPORTACION,
      { includeMetadata: true, batchSize: 1, pollingIntervalSeconds: 2 },
      async (trabajos) => {
        try {
          for (const trabajo of trabajos)
            await this.validador.procesar(trabajo.data, trabajo.retryCount >= trabajo.retryLimit);
        } catch {
          throw new Error('No se pudo procesar la importación. El trabajo se reintentará.');
        }
      },
    );
  }
}
