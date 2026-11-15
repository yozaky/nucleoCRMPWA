import { InjectionToken, Injectable, inject } from '@angular/core';
import { TimeoutError, firstValueFrom, timeout } from 'rxjs';
import type { OperacionPush } from 'shared';
import { ApiClient } from './api-client.js';
import { ApiError } from './api-error.js';
import type { Observable } from 'rxjs';

/** Techo por petición de sync: un proxy lento o colgado no retiene el ciclo; reintenta. */
export const ESPERA_SYNC_MS = new InjectionToken<number>('ESPERA_SYNC_MS', {
  factory: () => 45_000,
});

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
  private readonly espera = inject(ESPERA_SYNC_MS);
  async metodosPago(): Promise<unknown> {
    const { metodosPagoListaSchema } = await import('shared');
    return this.pedir(
      this.api.request('GET', '/pagos/metodos', metodosPagoListaSchema, { silenciosa: true }),
    );
  }
  async bootstrap(cursor: string | null): Promise<unknown> {
    const { syncBootstrapRespuestaSchema } = await import('shared');
    return this.pedir(
      this.api.request('GET', '/sync/bootstrap', syncBootstrapRespuestaSchema, {
        silenciosa: true,
        params: cursor ? { cursor } : {},
        // El lote de descarga arma muchas consultas por fila sobre el pooler;
        // el techo HTTP debe superar al de espera del motor (45 s).
        timeoutMs: this.espera + 15_000,
      }),
    );
  }
  async pull(cursor: string): Promise<unknown> {
    const { syncPullRespuestaSchema } = await import('shared');
    return this.pedir(
      this.api.request('GET', '/sync/pull', syncPullRespuestaSchema, {
        silenciosa: true,
        params: { cursor },
        timeoutMs: this.espera + 15_000,
      }),
    );
  }
  async push(operaciones: OperacionPush[]): Promise<unknown> {
    const { syncPushEntradaSchema, syncPushRespuestaSchema } = await import('shared');
    const body = syncPushEntradaSchema.parse({ operaciones });
    return this.pedir(
      this.api.request('POST', '/sync/push', syncPushRespuestaSchema, {
        silenciosa: true,
        body,
        timeoutMs: this.espera + 15_000,
      }),
    );
  }

  private async pedir(observacion: Observable<unknown>): Promise<unknown> {
    try {
      return await firstValueFrom(observacion.pipe(timeout({ first: this.espera })));
    } catch (error) {
      // Un corte de espera no es un rechazo del servidor: el motor reintenta como
      // sin conexión y el servidor decide idempotencia por op_id.
      if (error instanceof TimeoutError)
        throw new ApiError(
          0,
          'SIN_CONEXION',
          'No se pudo conectar con el servidor. Revisa tu conexión y vuelve a intentar.',
        );
      throw error;
    }
  }
}
