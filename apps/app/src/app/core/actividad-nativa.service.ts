import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, InjectionToken, inject, signal } from '@angular/core';
import type { AppPlugin } from '@capacitor/app';
import { ES_NATIVO } from './refresh-store.js';

export const CARGAR_APP_NATIVA = new InjectionToken<(() => Promise<AppPlugin>) | null>(
  'Ciclo de vida nativo',
  {
    factory: () => (inject(ES_NATIVO) ? async () => (await import('@capacitor/app')).App : null),
  },
);

@Injectable({ providedIn: 'root' })
export class ActividadNativaService {
  private readonly estado = signal(true);
  readonly activa = this.estado.asReadonly();

  constructor() {
    const cargar = inject(CARGAR_APP_NATIVA),
      documento = inject(DOCUMENT);
    let destruido = false,
      revision = 0;
    let retirar: (() => Promise<void>) | undefined;
    inject(DestroyRef).onDestroy(() => {
      destruido = true;
      void retirar?.().catch(() => undefined);
    });
    if (cargar)
      void (async () => {
        try {
          const app = await cargar();
          if (destruido) return;
          const actualizar = (activa: boolean) => {
            if (destruido) return;
            revision++;
            if (this.estado() === activa) return;
            this.estado.set(activa);
            // Reutiliza la pausa y recuperación de sesión del motor existente.
            documento.dispatchEvent(new Event('visibilitychange'));
          };
          const listener = await app.addListener('appStateChange', (estado) =>
            actualizar(estado.isActive),
          );
          retirar = () => listener.remove();
          if (destruido) {
            await retirar();
            return;
          }
          const actual = revision;
          const estado = await app.getState();
          if (actual === revision) actualizar(estado.isActive);
        } catch {
          // La visibilidad web conserva su comportamiento si el puente falla.
        }
      })();
  }
}
