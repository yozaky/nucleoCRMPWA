import { Injectable, Logger, type OnModuleInit, type OnModuleDestroy } from '@nestjs/common';
import { z } from 'zod';
import { idSchema } from 'shared';
import { ColaJobsService } from '../jobs/cola-jobs.service.js';
import { DespacharPushService } from './despachar-push.service.js';
import { EntregarAvisosService } from './entregar-avisos.service.js';
const trabajo = z.strictObject({ empresa_id: idSchema });
@Injectable()
export class NotificacionesWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificacionesWorker.name);
  private activo = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private revision: Promise<void> | undefined;
  constructor(
    private readonly colas: ColaJobsService,
    private readonly despacho: DespacharPushService,
    private readonly entrega: EntregarAvisosService,
  ) {}
  async onModuleInit() {
    const cola = await this.colas.obtener(true);
    await cola.work<unknown>(
      'notificaciones_push',
      { batchSize: 1, pollingIntervalSeconds: 2 },
      async (filas) => {
        try {
          for (const f of filas) {
            const e = trabajo.safeParse(f.data);
            if (e.success) await this.entrega.procesar(e.data.empresa_id);
          }
        } catch {
          throw new Error('No se pudieron procesar los avisos. Se reintentará.');
        }
      },
    );
    this.activo = true;
    this.revision = this.revisar();
  }
  private async revisar() {
    try {
      await this.despacho.despachar();
    } catch {
      this.logger.error('No se pudieron programar los avisos. Se reintentará.');
    } finally {
      if (this.activo) {
        this.timer = setTimeout(() => {
          this.revision = this.revisar();
        }, 60000);
        this.timer.unref();
      }
    }
  }
  async onModuleDestroy() {
    this.activo = false;
    if (this.timer) clearTimeout(this.timer);
    await this.revision;
  }
}
