import { DOCUMENT } from '@angular/common';
import { InjectionToken, inject } from '@angular/core';
import { ES_NATIVO } from './refresh-store.js';
import { crearBloqueoWebSync, type BloqueoSync } from './programador-sync.js';

let colaNativa: Promise<unknown> = Promise.resolve();

/** Solo para una app nativa sin Web Locks; comparte exclusión dentro del mismo WebView. */
export function crearBloqueoNativoSync(): BloqueoSync {
  return (signal, accion) =>
    new Promise<void>((resolve, reject) => {
      if (signal.aborted) {
        reject(new DOMException('Espera cancelada.', 'AbortError'));
        return;
      }
      const cancelar = () => reject(new DOMException('Espera cancelada.', 'AbortError'));
      signal.addEventListener('abort', cancelar, { once: true });
      const turno = colaNativa.then(async () => {
        signal.removeEventListener('abort', cancelar);
        if (!signal.aborted) await accion();
      });
      colaNativa = turno.catch(() => {});
      void turno.then(resolve, reject).finally(() => signal.removeEventListener('abort', cancelar));
    });
}

export const BLOQUEO_SYNC = new InjectionToken<BloqueoSync>('BLOQUEO_SYNC', {
  factory: () => {
    const locks = inject(DOCUMENT).defaultView?.navigator.locks;
    const nativo = inject(ES_NATIVO);
    if (locks || !nativo) return crearBloqueoWebSync(locks);
    return crearBloqueoNativoSync();
  },
});
