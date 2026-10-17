import { DestroyRef, inject, signal, type Signal } from '@angular/core';
import { Dexie, liveQuery } from 'dexie';

export interface ConsultaLocal<T> {
  readonly datos: Signal<T>;
  readonly cargando: Signal<boolean>;
  readonly error: Signal<string | null>;
}

/** Crear en el contexto del componente o pasar su DestroyRef explícitamente. */
export function consultaLocal<T>(
  consultar: () => Promise<T>,
  inicial: T,
  destruir: DestroyRef = inject(DestroyRef),
): ConsultaLocal<T> {
  const datos = signal(inicial);
  const cargando = signal(true);
  const error = signal<string | null>(null);
  if (!Dexie.dependencies.indexedDB) {
    cargando.set(false);
    error.set('El almacenamiento local no está disponible. Permite guardar datos para continuar.');
    return {
      datos: datos.asReadonly(),
      cargando: cargando.asReadonly(),
      error: error.asReadonly(),
    };
  }
  const suscripcion = liveQuery(consultar).subscribe({
    next: (valor) => {
      datos.set(valor);
      cargando.set(false);
      error.set(null);
    },
    error: () => {
      datos.set(inicial);
      cargando.set(false);
      error.set('No se pudieron leer los datos del dispositivo. Vuelve a abrir la pantalla.');
    },
  });
  destruir.onDestroy(() => {
    suscripcion.unsubscribe();
    datos.set(inicial);
  });
  return { datos: datos.asReadonly(), cargando: cargando.asReadonly(), error: error.asReadonly() };
}
