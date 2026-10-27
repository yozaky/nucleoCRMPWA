import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, InjectionToken, inject, signal } from '@angular/core';
import type { NetworkPlugin, ConnectionStatus } from '@capacitor/network';
import { ES_NATIVO } from './refresh-store.js';

export const CARGAR_RED_NATIVA = new InjectionToken<
  (() => Promise<Pick<NetworkPlugin, 'getStatus' | 'addListener'>>) | null
>('Red nativa', {
  factory: () =>
    inject(ES_NATIVO)
      ? async () => {
          const { Network } = await import('@capacitor/network');
          return {
            getStatus: () => Network.getStatus(),
            addListener: (evento, callback) => Network.addListener(evento, callback),
          };
        }
      : null,
});

@Injectable({ providedIn: 'root' })
export class RedService {
  private readonly ventana = inject(DOCUMENT).defaultView;
  private readonly estado = signal(this.ventana?.navigator.onLine ?? false);
  private readonly tipo = signal<string | undefined>(undefined);
  readonly tipoConexion = this.tipo.asReadonly();
  readonly enLinea = this.estado.asReadonly();

  constructor() {
    const cargar = inject(CARGAR_RED_NATIVA);
    let destruido = false;
    let revision = 0;
    let nativaLista = false;
    let retirar: (() => Promise<void>) | undefined;
    // Indica la conexión del dispositivo; no garantiza que el API esté disponible.
    const conectar = () => {
      if (!nativaLista) this.estado.set(true);
    };
    const desconectar = () => {
      if (!nativaLista) this.estado.set(false);
    };
    this.ventana?.addEventListener('online', conectar);
    this.ventana?.addEventListener('offline', desconectar);
    inject(DestroyRef).onDestroy(() => {
      destruido = true;
      void retirar?.().catch(() => undefined);
      this.ventana?.removeEventListener('online', conectar);
      this.ventana?.removeEventListener('offline', desconectar);
    });
    if (cargar)
      void (async () => {
        try {
          const plugin = await cargar();
          if (destruido) return;
          const actualizar = (estado: ConnectionStatus) => {
            if (destruido) return;
            const anterior = this.estado();
            revision++;
            nativaLista = true;
            this.estado.set(estado.connected);
            this.tipo.set(estado.connectionType);
            if (anterior !== estado.connected)
              this.ventana?.dispatchEvent(new Event(estado.connected ? 'online' : 'offline'));
          };
          const listener = await plugin.addListener('networkStatusChange', actualizar);
          retirar = () => listener.remove();
          if (destruido) {
            await retirar();
            return;
          }
          const actual = revision;
          const estado = await plugin.getStatus();
          if (revision === actual) actualizar(estado);
        } catch {
          // Los eventos web siguen disponibles si el puente no puede iniciarse.
        }
      })();
  }
}
