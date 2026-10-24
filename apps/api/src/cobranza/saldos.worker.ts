import { Injectable, Logger, type OnModuleInit, type OnModuleDestroy } from '@nestjs/common';
import { ColaJobsService } from '../jobs/cola-jobs.service.js';
import { DespacharSaldosService } from './despachar-saldos.service.js';
import { VerificarSaldosService } from './verificar-saldos.service.js';
import { COLA_VERIFICAR_SALDOS, trabajoSaldosSchema } from './saldos-contrato.js';

@Injectable()
export class SaldosWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SaldosWorker.name);
  private activo = false;
  private temporizador: ReturnType<typeof setTimeout> | undefined;
  private revision: Promise<void> | undefined;

  constructor(
    private readonly colas: ColaJobsService,
    private readonly despachador: DespacharSaldosService,
    private readonly verificador: VerificarSaldosService,
  ) {}

  async onModuleInit(): Promise<void> {
    const cola = await this.colas.obtener(true);
    await cola.work<unknown>(
      COLA_VERIFICAR_SALDOS,
      { batchSize: 1, pollingIntervalSeconds: 2 },
      async (trabajos) => {
        try {
          for (const trabajo of trabajos) {
            const entrada = trabajoSaldosSchema.safeParse(trabajo.data);
            if (!entrada.success) continue;
            let cursor = entrada.data.cursor;
            const limiteTiempo = Date.now() + 60_000;
            for (let lote = 0; lote < 10; lote++) {
              const r = await this.verificador.procesar({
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
            // Repetir un lote confirmado conserva una sola evidencia por diferencia.
            if (cursor) {
              const id = await cola.send(COLA_VERIFICAR_SALDOS, {
                empresa_id: entrada.data.empresa_id,
                cursor,
              });
              if (!id) throw new Error('No se pudo continuar la revisión de saldos.');
            }
          }
        } catch {
          // pg-boss persiste este error: no propagar consultas ni datos internos.
          throw new Error('No se pudieron verificar los saldos. El trabajo se reintentará.');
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
      this.logger.error('No se pudo programar la revisión nocturna de saldos. Se reintentará.');
    } finally {
      if (this.activo) {
        this.temporizador = setTimeout(() => {
          this.revision = this.revisar();
        }, 60_000);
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
