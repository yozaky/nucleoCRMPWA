import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, InjectionToken, inject, signal } from '@angular/core';
import { API_ORIGIN } from './api-context.js';

export const RELOJ_DATOS = new InjectionToken<() => Date>('RELOJ_DATOS', {
  factory: () => () => new Date(),
});
export const CLAVE_USO_DATOS = 'nu-uso-datos';
interface UsoMensual {
  mes: string;
  bytes: number;
}
function mesLocal(fecha: Date): string {
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}`;
}
function leerUso(valor: string | null, mes: string): UsoMensual {
  try {
    const datos: unknown = JSON.parse(valor ?? 'null');
    if (
      typeof datos === 'object' &&
      datos !== null &&
      'mes' in datos &&
      datos.mes === mes &&
      'bytes' in datos &&
      typeof datos.bytes === 'number' &&
      Number.isSafeInteger(datos.bytes) &&
      datos.bytes >= 0
    )
      return { mes, bytes: datos.bytes };
  } catch {
    // Un registro inválido no se interpreta como consumo.
  }
  return { mes, bytes: 0 };
}

@Injectable({ providedIn: 'root' })
export class UsoDatosService {
  private readonly documento = inject(DOCUMENT);
  private readonly ventana = this.documento.defaultView;
  private readonly reloj = inject(RELOJ_DATOS);
  private readonly origenApi = inject(API_ORIGIN);
  private readonly destroyRef = inject(DestroyRef);
  private readonly valor = signal<UsoMensual>({ mes: mesLocal(this.reloj()), bytes: 0 });
  private readonly error = signal('');
  private cola: Promise<void> = Promise.resolve();
  private iniciado = false;
  readonly uso = this.valor.asReadonly();
  readonly aviso = this.error.asReadonly();
  readonly disponible = signal(false);

  iniciar(): void {
    if (this.iniciado) return;
    this.iniciado = true;
    this.refrescar();
    const refrescar = () => this.refrescar();
    const sincronizar = (evento: StorageEvent) => {
      if (evento.key === CLAVE_USO_DATOS || evento.key === null) {
        this.valor.set(leerUso(evento.newValue, mesLocal(this.reloj())));
        this.error.set('');
      }
    };
    this.documento.addEventListener('visibilitychange', refrescar);
    this.ventana?.addEventListener('storage', sincronizar);
    let observador: PerformanceObserver | undefined;
    const navegacion = () => {
      for (const entrada of this.ventana?.performance.getEntriesByType('navigation') ?? [])
        this.registrarEntrada(entrada);
    };
    if (typeof PerformanceObserver !== 'undefined') {
      try {
        observador = new PerformanceObserver((lista) => {
          for (const entrada of lista.getEntries()) this.registrarEntrada(entrada);
        });
        observador.observe({ type: 'resource', buffered: true });
        this.disponible.set(true);
        if (this.documento.readyState === 'complete') navegacion();
        else this.ventana?.addEventListener('load', navegacion, { once: true });
      } catch {
        observador?.disconnect();
      }
    }
    this.destroyRef.onDestroy(() => {
      observador?.disconnect();
      this.documento.removeEventListener('visibilitychange', refrescar);
      this.ventana?.removeEventListener('storage', sincronizar);
      this.ventana?.removeEventListener('load', navegacion);
    });
  }

  private registrarEntrada(entrada: PerformanceEntry): void {
    if (!('transferSize' in entrada) || typeof entrada.transferSize !== 'number') return;
    try {
      const url = new URL(entrada.name);
      const origen = this.ventana?.location.origin;
      if (url.origin !== origen && url.origin !== this.origenApi) return;
      const fecha = new Date((this.ventana?.performance.timeOrigin ?? 0) + entrada.startTime);
      void this.registrarDescarga(entrada.transferSize, fecha);
    } catch {
      // No se conserva la URL ni se mide un recurso ajeno a la aplicación.
    }
  }

  /** Resource Timing es la única fuente de descargas, incluidos los resultados de sync. */
  registrarDescarga(bytes: number, fecha = this.reloj()): Promise<void> {
    return this.registrarBytes(bytes, fecha);
  }

  /** Tamaño UTF-8 del cuerpo de cada intento de push; no incluye cabeceras ni respuestas. */
  registrarEnvio(bytes: number, fecha = this.reloj()): Promise<void> {
    return this.registrarBytes(bytes, fecha);
  }

  private registrarBytes(bytes: number, fecha: Date): Promise<void> {
    if (!Number.isSafeInteger(bytes) || bytes <= 0 || mesLocal(fecha) !== mesLocal(this.reloj()))
      return Promise.resolve();
    const acumular = () => {
      this.refrescar();
      if (mesLocal(fecha) !== this.valor().mes) return;
      const uso = {
        mes: this.valor().mes,
        bytes: Math.min(Number.MAX_SAFE_INTEGER, this.valor().bytes + bytes),
      };
      this.valor.set(uso);
      try {
        this.ventana?.localStorage.setItem(CLAVE_USO_DATOS, JSON.stringify(uso));
      } catch {
        this.error.set(
          'El contador no se pudo guardar. Esta página seguirá contando mientras esté abierta.',
        );
      }
    };
    this.cola = this.cola
      .then(async () => {
        const locks = this.ventana?.navigator.locks;
        if (locks) await locks.request(CLAVE_USO_DATOS, acumular);
        else acumular();
      })
      .catch(() => {
        this.error.set('No se pudo actualizar el contador de este dispositivo.');
      });
    return this.cola;
  }

  private refrescar(): void {
    const mes = mesLocal(this.reloj());
    if (this.valor().mes !== mes) this.valor.set({ mes, bytes: 0 });
    try {
      const guardado = leerUso(this.ventana?.localStorage.getItem(CLAVE_USO_DATOS) ?? null, mes);
      // Conserva también lo medido en memoria si una escritura anterior fue rechazada.
      this.valor.set({ mes, bytes: Math.max(guardado.bytes, this.valor().bytes) });
    } catch {
      this.error.set('El contador solo está disponible mientras esta página siga abierta.');
    }
  }
}
