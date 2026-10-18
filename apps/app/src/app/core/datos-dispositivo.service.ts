import { Injectable, InjectionToken, inject } from '@angular/core';
import type { DatosSesion } from '../data/datos-sesion.js';

export const CREAR_DATOS_DISPOSITIVO = new InjectionToken<() => Promise<DatosSesion>>(
  'CREAR_DATOS_DISPOSITIVO',
  {
    factory: () => async () => {
      const [{ BaseLocal }, { DatosSesion }] = await Promise.all([
        import('../data/base-local.js'),
        import('../data/datos-sesion.js'),
      ]);
      return new DatosSesion(new BaseLocal());
    },
  },
);

/** Comparte la base sin depender de HTTP ni de SessionService. Carga Dexie al necesitarlo. */
@Injectable({ providedIn: 'root' })
export class DatosDispositivoService {
  private readonly crear = inject(CREAR_DATOS_DISPOSITIVO);
  private instancia: Promise<DatosSesion> | undefined;

  abrir(): Promise<DatosSesion> {
    if (!this.instancia) {
      const apertura = this.crear();
      this.instancia = apertura;
      void apertura.catch(() => {
        if (this.instancia === apertura) this.instancia = undefined;
      });
    }
    return this.instancia;
  }
}
