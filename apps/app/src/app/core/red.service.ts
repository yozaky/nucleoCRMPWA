import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class RedService {
  private readonly ventana = inject(DOCUMENT).defaultView;
  private readonly estado = signal(this.ventana?.navigator.onLine ?? false);
  readonly enLinea = this.estado.asReadonly();

  constructor() {
    // Indica la conexión del dispositivo; no garantiza que el API esté disponible.
    const conectar = () => this.estado.set(true);
    const desconectar = () => this.estado.set(false);
    this.ventana?.addEventListener('online', conectar);
    this.ventana?.addEventListener('offline', desconectar);
    inject(DestroyRef).onDestroy(() => {
      this.ventana?.removeEventListener('online', conectar);
      this.ventana?.removeEventListener('offline', desconectar);
    });
  }
}
