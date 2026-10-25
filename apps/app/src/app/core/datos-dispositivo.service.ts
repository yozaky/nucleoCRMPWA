import { Injectable, InjectionToken, inject } from '@angular/core';
import type { DatosSesion } from '../data/datos-sesion.js';
import { errorAlmacenLocal } from './error-almacen-local.js';

export const CREAR_DATOS_DISPOSITIVO = new InjectionToken<() => Promise<DatosSesion>>(
  'CREAR_DATOS_DISPOSITIVO',
  {
    factory: () => async () => {
      const [{ BaseLocal }, { DatosSesion }] = await Promise.all([
        import('../data/base-local.js').catch((error: unknown) => {
          throw errorAlmacenLocal(error, 'modulo-base');
        }),
        import('../data/datos-sesion.js').catch((error: unknown) => {
          throw errorAlmacenLocal(error, 'modulo-sesion');
        }),
      ]);
      try {
        return new DatosSesion(new BaseLocal());
      } catch (error) {
        throw errorAlmacenLocal(error, 'estructura');
      }
    },
  },
);

/** Comparte la base sin depender de HTTP ni de SessionService. Carga Dexie al necesitarlo. */
@Injectable({ providedIn: 'root' })
export class DatosDispositivoService {
  private readonly crear = inject(CREAR_DATOS_DISPOSITIVO);
  private instancia: Promise<DatosSesion> | undefined;
  private datos: DatosSesion | undefined;

  abrir(): Promise<DatosSesion> {
    if (this.instancia) return this.instancia;
    if (this.datos?.base.isOpen()) return Promise.resolve(this.datos);
    const apertura = this.abrirBase();
    this.instancia = apertura;
    void apertura
      .finally(() => {
        if (this.instancia === apertura) this.instancia = undefined;
      })
      .catch(() => {});
    return apertura;
  }

  private async abrirBase(): Promise<DatosSesion> {
    let datos = this.datos;
    if (!datos) {
      try {
        datos = await this.crear();
      } catch (error) {
        throw errorAlmacenLocal(error, 'carga');
      }
    }
    try {
      // Dexie debe abrir antes de publicar la instancia; una apertura fallida es reintentable.
      // Al cerrarse una conexión ya usada se reabre la misma base y conserva su ámbito.
      await datos.base.open();
      this.datos = datos;
      return datos;
    } catch (error) {
      throw errorAlmacenLocal(error, 'apertura');
    }
  }
}
