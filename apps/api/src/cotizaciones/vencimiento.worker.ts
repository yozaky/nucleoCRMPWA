import { Injectable, Logger, type OnModuleInit, type OnModuleDestroy } from '@nestjs/common';
import { ColaJobsService } from '../jobs/cola-jobs.service.js';
import { DespacharVencimientosService } from './despachar-vencimientos.service.js';
import { VencerCotizacionesService } from './vencer-cotizaciones.service.js';
import {
  COLA_VENCER_COTIZACIONES,
  LOTE_VENCIMIENTO,
  trabajoVencimientoSchema,
} from './vencimiento-contrato.js';

@Injectable()
export class VencimientoWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(VencimientoWorker.name);
  private activo = false;
  private temporizador: ReturnType<typeof setTimeout> | undefined;
  private revision: Promise<void> | undefined;

  constructor(
    private readonly colas: ColaJobsService,
    private readonly despachador: DespacharVencimientosService,
    private readonly vencimiento: VencerCotizacionesService,
  ) {}

  async onModuleInit(): Promise<void> {
    const cola = await this.colas.obtener(true);
    await cola.work<unknown>(
      COLA_VENCER_COTIZACIONES,
      { batchSize: 1, pollingIntervalSeconds: 2 },
      async (trabajos) => {
        try {
          for (const trabajo of trabajos) {
            const entrada = trabajoVencimientoSchema.safeParse(trabajo.data);
            if (!entrada.success) continue;
            let cantidad = 0;
            const limiteTiempo = Date.now() + 60_000;
            for (let lote = 0; lote < 10; lote++) {
              cantidad = await this.vencimiento.procesar(entrada.data);
              if (cantidad < LOTE_VENCIMIENTO || Date.now() >= limiteTiempo) break;
            }
            // Confirma lotes pequeños y deja otro trabajo durable si quedan documentos.
            if (cantidad === LOTE_VENCIMIENTO) {
              const id = await cola.send(COLA_VENCER_COTIZACIONES, entrada.data);
              if (!id) throw new Error('No se pudo continuar el vencimiento.');
            }
          }
        } catch {
          // pg-boss guarda el error del handler: jamás entregar excepciones SQL ni datos.
          throw new Error(
            'No se pudo revisar la vigencia de las cotizaciones. El trabajo se reintentará.',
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
      this.logger.error('No se pudo iniciar la revisión diaria de cotizaciones. Se reintentará.');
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
