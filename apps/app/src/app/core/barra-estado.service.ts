import { DestroyRef, Injectable, InjectionToken, inject } from '@angular/core';
import { ES_NATIVO } from './refresh-store.js';

type AplicarEstilo = (oscuro: boolean) => Promise<void>;
export const CARGAR_BARRA_ESTADO = new InjectionToken<(() => Promise<AplicarEstilo>) | null>(
  'Estilo de barra nativa',
  {
    factory: () =>
      inject(ES_NATIVO)
        ? async () => {
            const { StatusBar, Style } = await import('@capacitor/status-bar');
            return (oscuro) => StatusBar.setStyle({ style: oscuro ? Style.Dark : Style.Light });
          }
        : null,
  },
);

@Injectable({ providedIn: 'root' })
export class BarraEstadoService {
  private readonly cargar = inject(CARGAR_BARRA_ESTADO);
  private cargada: Promise<AplicarEstilo> | undefined;
  private cola = Promise.resolve();
  private revision = 0;
  private destruido = false;
  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
    });
  }

  actualizar(oscuro: boolean): Promise<void> {
    if (!this.cargar || this.destruido) return Promise.resolve();
    const cargar = this.cargar,
      revision = ++this.revision;
    this.cola = this.cola
      .then(async () => {
        this.cargada ??= cargar().catch(() => {
          this.cargada = undefined;
          throw new Error('Barra no disponible.');
        });
        const aplicar = await this.cargada;
        if (!this.destruido && revision === this.revision) await aplicar(oscuro);
      })
      .catch(() => {
        // La vista conserva su tema aunque el sistema no acepte actualizar la barra.
      });
    return this.cola;
  }
}
