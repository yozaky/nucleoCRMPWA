import { Injectable, Logger, type OnModuleInit, type OnModuleDestroy } from '@nestjs/common';
import { ColaJobsService } from '../jobs/cola-jobs.service.js';
import { DespacharRecordatoriosService } from './despachar-recordatorios.service.js';
import { GenerarRecordatoriosService } from './generar-recordatorios.service.js';
import { COLA_RECORDATORIOS_COBRO, trabajoRecordatoriosSchema } from './recordatorios-contrato.js';
@Injectable()
export class RecordatoriosWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RecordatoriosWorker.name);
  private activo = false;
  private temporizador: ReturnType<typeof setTimeout> | undefined;
  private revision: Promise<void> | undefined;
  constructor(
    private readonly colas: ColaJobsService,
    private readonly despachador: DespacharRecordatoriosService,
    private readonly generador: GenerarRecordatoriosService,
  ) {}
  async onModuleInit(): Promise<void> {
    const cola = await this.colas.obtener(true);
    await cola.work<unknown>(
      COLA_RECORDATORIOS_COBRO,
      { batchSize: 1, pollingIntervalSeconds: 2 },
      async (trabajos) => {
        try {
          for (const trabajo of trabajos) {
            const entrada = trabajoRecordatoriosSchema.safeParse(trabajo.data);
            if (!entrada.success) continue;
            let cursor = entrada.data.cursor;
            const limiteTiempo = Date.now() + 60000;
            for (let lote = 0; lote < 10; lote++) {
              const r = await this.generador.procesar({
                ...entrada.data,
                ...(cursor ? { cursor } : {}),
              });
              if (!r.cursor) {
                cursor = undefined;
                break;
              }
              cursor = r.cursor;
              if (Date.now() >= limiteTiempo) break;
            }
            // Repetir un lote confirmado conserva una sola notificación por recordatorio.
            if (cursor) {
              const id = await cola.send(COLA_RECORDATORIOS_COBRO, { ...entrada.data, cursor });
              if (!id) throw new Error('No se pudo continuar la generación.');
            }
          }
        } catch {
          throw new Error(
            'No se pudieron generar los recordatorios de cobro. El trabajo se reintentará.',
          );
        }
      },
    );
    this.activo = true;
    this.revision = this.revisar();
  }
  private async revisar(): Promise<void> {
    try {
      await this.despachador.despachar();
    } catch {
      this.logger.error('No se pudo programar la cobranza diaria. Se reintentará.');
    } finally {
      if (this.activo) {
        this.temporizador = setTimeout(() => {
          this.revision = this.revisar();
        }, 60000);
        this.temporizador.unref();
      }
    }
  }
  async onModuleDestroy(): Promise<void> {
    this.activo = false;
    if (this.temporizador) clearTimeout(this.temporizador);
    await this.revision;
  }
}
