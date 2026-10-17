import { Injectable, InjectionToken, inject } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { ApiError } from './api-error.js';

export const ES_NATIVO = new InjectionToken<boolean>('ES_NATIVO', {
  factory: () => Capacitor.isNativePlatform(),
});

export interface AlmacenRefresh {
  leer(): Promise<unknown>;
  guardar(token: string): Promise<void>;
  borrar(): Promise<void>;
}
export const CARGAR_ALMACEN_REFRESH = new InjectionToken<() => Promise<AlmacenRefresh>>(
  'CARGAR_ALMACEN_REFRESH',
  {
    factory: () => async () => {
      const { SecureStorage } = await import('@aparajita/capacitor-secure-storage');
      await SecureStorage.setKeyPrefix('nucleo_sesion_');
      await SecureStorage.setSynchronize(false);
      return {
        leer: () => SecureStorage.get('refresh', false, false),
        guardar: (token) => SecureStorage.set('refresh', token, false, false),
        borrar: async () => {
          await SecureStorage.remove('refresh', false);
        },
      };
    },
  },
);

export function esRefresh(token: unknown): token is string {
  return typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token);
}

@Injectable({ providedIn: 'root' })
export class RefreshStore {
  readonly nativo = inject(ES_NATIVO);
  private readonly cargar = inject(CARGAR_ALMACEN_REFRESH);
  private almacen: Promise<AlmacenRefresh> | undefined;

  private obtener(): Promise<AlmacenRefresh> {
    // El plugin web usa localStorage sin cifrar: nunca se carga desde la PWA.
    this.almacen ??= this.cargar().catch(() => {
      this.almacen = undefined;
      throw this.error();
    });
    return this.almacen;
  }

  async leer(): Promise<string | null> {
    if (!this.nativo) return null;
    try {
      const almacen = await this.obtener();
      const token = await almacen.leer();
      if (token === null) return null;
      if (!esRefresh(token)) {
        await almacen.borrar();
        throw this.error();
      }
      return token;
    } catch {
      throw this.error();
    }
  }

  async guardar(token: string): Promise<void> {
    if (!this.nativo) return;
    if (!esRefresh(token)) throw this.error();
    try {
      await (await this.obtener()).guardar(token);
    } catch {
      throw this.error();
    }
  }

  async borrar(): Promise<void> {
    if (!this.nativo) return;
    try {
      await (await this.obtener()).borrar();
    } catch {
      throw this.error();
    }
  }

  private error(): ApiError {
    return new ApiError(
      0,
      'ALMACEN_NO_DISPONIBLE',
      'No se pudo usar el almacén seguro del dispositivo. Vuelve a abrir la aplicación e inicia sesión.',
    );
  }
}
