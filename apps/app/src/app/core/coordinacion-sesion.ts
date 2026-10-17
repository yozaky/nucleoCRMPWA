import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, InjectionToken, inject } from '@angular/core';
import { ApiError } from './api-error.js';
import { ES_NATIVO } from './refresh-store.js';

export interface TokenCompartido {
  readonly access_token: string;
  readonly expira_en: number;
}
export interface InstantaneaSesion {
  readonly revision: number;
  readonly token: TokenCompartido | null;
}
export interface CanalSesion {
  enviar(datos: unknown): void;
  escuchar(recibir: (datos: unknown) => void): () => void;
  cerrar(): void;
}
export interface SuperficieSesion {
  readonly nativo: boolean;
  bloquear?<T>(accion: () => Promise<T>): Promise<T>;
  crearCanal?(): CanalSesion;
}

export const SUPERFICIE_SESION = new InjectionToken<SuperficieSesion>('SUPERFICIE_SESION', {
  factory: () => {
    if (inject(ES_NATIVO)) return { nativo: true };
    const ventana = inject(DOCUMENT).defaultView;
    const locks = ventana?.navigator.locks;
    return {
      nativo: false,
      ...(locks
        ? {
            bloquear: async <T>(accion: () => Promise<T>): Promise<T> =>
              await locks.request('nucleo-sesion-v1', { mode: 'exclusive' }, accion),
          }
        : {}),
      ...(ventana && typeof ventana.BroadcastChannel === 'function'
        ? {
            crearCanal: () => {
              const canal = new ventana.BroadcastChannel('nucleo-sesion-v1');
              return {
                enviar: (datos: unknown) => canal.postMessage(datos),
                escuchar: (recibir: (datos: unknown) => void) => {
                  const manejar = (evento: MessageEvent<unknown>) => recibir(evento.data);
                  canal.addEventListener('message', manejar);
                  return () => canal.removeEventListener('message', manejar);
                },
                cerrar: () => canal.close(),
              };
            },
          }
        : {}),
    };
  },
});

export interface ControlSesion {
  leer(): InstantaneaSesion;
  guardar(token: TokenCompartido | null): void;
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return valor !== null && typeof valor === 'object' && !Array.isArray(valor);
}
function esToken(valor: unknown): valor is TokenCompartido {
  return (
    esObjeto(valor) &&
    typeof valor['access_token'] === 'string' &&
    valor['access_token'].length >= 100 &&
    valor['access_token'].length <= 4096 &&
    Number.isSafeInteger(valor['expira_en']) &&
    Number(valor['expira_en']) > 0
  );
}
function esInstantanea(valor: unknown): valor is InstantaneaSesion {
  return (
    esObjeto(valor) &&
    Number.isSafeInteger(valor['revision']) &&
    Number(valor['revision']) >= 0 &&
    (valor['token'] === null || esToken(valor['token']))
  );
}

/** Comparte únicamente JWT en memoria; el refresh web permanece en su cookie HttpOnly. */
@Injectable({ providedIn: 'root' })
export class CoordinacionSesion {
  private readonly superficie = inject(SUPERFICIE_SESION);
  private readonly oyentes = new Set<(sesion: InstantaneaSesion) => void>();
  private cola: Promise<unknown> = Promise.resolve();
  private instantanea: InstantaneaSesion = { revision: 0, token: null };
  private canal: CanalSesion | undefined;
  private retirar: (() => void) | undefined;
  private destruida = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destruida = true;
      this.retirar?.();
      this.canal?.cerrar();
      this.oyentes.clear();
      this.instantanea = { revision: 0, token: null };
    });
  }

  escuchar(oyente: (sesion: InstantaneaSesion) => void): () => void {
    this.oyentes.add(oyente);
    return () => {
      this.oyentes.delete(oyente);
    };
  }

  ejecutar<T>(accion: (control: ControlSesion) => Promise<T>): Promise<T> {
    const ejecutar = async () => {
      this.iniciarCanal();
      const dentroDelBloqueo = async () => {
        if (!this.superficie.nativo) {
          // La consulta ocurre dentro del bloqueo: el último escritor ya terminó su rotación.
          this.enviar({ tipo: 'consulta' });
          await new Promise<void>((resolver) => setTimeout(resolver, 60));
        }
        if (this.destruida) throw this.error();
        let activo = true;
        const comprobar = () => {
          if (!activo || this.destruida) throw this.error();
        };
        try {
          return await accion({
            leer: () => {
              comprobar();
              return structuredClone(this.instantanea);
            },
            guardar: (token) => {
              comprobar();
              if (token !== null && !esToken(token)) throw this.error();
              const siguiente = this.instantanea.revision + 1;
              if (!Number.isSafeInteger(siguiente)) throw this.error();
              this.instantanea = {
                revision: siguiente,
                token: token ? structuredClone(token) : null,
              };
              this.enviar({ tipo: 'estado', sesion: this.instantanea });
            },
          });
        } finally {
          activo = false;
        }
      };
      if (this.superficie.nativo) return dentroDelBloqueo();
      const bloquear = this.superficie.bloquear;
      if (!bloquear) throw this.error();
      return bloquear(dentroDelBloqueo);
    };
    const resultado = this.cola.then(ejecutar);
    this.cola = resultado.catch(() => {});
    return resultado;
  }

  private iniciarCanal(): void {
    if (this.destruida) throw this.error();
    if (this.superficie.nativo || this.canal) return;
    try {
      if (!this.superficie.crearCanal || !this.superficie.bloquear) throw this.error();
      this.canal = this.superficie.crearCanal();
      this.retirar = this.canal.escuchar((datos) => this.recibir(datos));
    } catch {
      throw this.error();
    }
  }

  private recibir(datos: unknown): void {
    if (this.destruida || !esObjeto(datos)) return;
    if (datos['tipo'] === 'consulta') {
      this.enviar({ tipo: 'estado', sesion: this.instantanea });
    } else if (datos['tipo'] === 'estado' && esInstantanea(datos['sesion'])) {
      const nueva = datos['sesion'];
      if (nueva.revision <= this.instantanea.revision) return;
      this.instantanea = structuredClone(nueva);
      for (const oyente of this.oyentes) oyente(structuredClone(nueva));
    }
  }

  private enviar(datos: unknown): void {
    try {
      this.canal?.enviar(datos);
    } catch {
      throw this.error();
    }
  }

  private error(): ApiError {
    return new ApiError(
      0,
      'COORDINACION_NO_DISPONIBLE',
      'No se pudo coordinar la sesión entre pestañas. Cierra las otras pestañas de Núcleo y vuelve a abrir la aplicación en un navegador actualizado.',
    );
  }
}
