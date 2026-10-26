import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { OperacionPush } from 'shared';
import { ApiClient } from './api-client.js';

export interface TransporteSync {
  bootstrap(cursor: string | null): Promise<unknown>;
  pull(cursor: string): Promise<unknown>;
  push(operaciones: OperacionPush[]): Promise<unknown>;
  metodosPago?(): Promise<unknown>;
}

/** Usa la sesión/versiones del cliente HTTP existente; los validadores se cargan al usarse. */
@Injectable({ providedIn: 'root' })
export class TransporteHttpSync implements TransporteSync {
  private readonly api = inject(ApiClient);
  async metodosPago(): Promise<unknown> {
    const { metodosPagoListaSchema } = await import('shared');
    return firstValueFrom(
      this.api.request('GET', '/pagos/metodos', metodosPagoListaSchema, { silenciosa: true }),
    );
  }
  async bootstrap(cursor: string | null): Promise<unknown> {
    const { syncBootstrapRespuestaSchema } = await import('shared');
    return firstValueFrom(
      this.api.request('GET', '/sync/bootstrap', syncBootstrapRespuestaSchema, {
        silenciosa: true,
        params: cursor ? { cursor } : {},
      }),
    );
  }
  async pull(cursor: string): Promise<unknown> {
    const { syncPullRespuestaSchema } = await import('shared');
    return firstValueFrom(
      this.api.request('GET', '/sync/pull', syncPullRespuestaSchema, {
        silenciosa: true,
        params: { cursor },
      }),
    );
  }
  async push(operaciones: OperacionPush[]): Promise<unknown> {
    const { syncPushEntradaSchema, syncPushRespuestaSchema } = await import('shared');
    const body = syncPushEntradaSchema.parse({ operaciones });
    return firstValueFrom(
      this.api.request('POST', '/sync/push', syncPushRespuestaSchema, { silenciosa: true, body }),
    );
  }
}
