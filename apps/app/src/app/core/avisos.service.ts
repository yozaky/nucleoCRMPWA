import { Injectable, computed, signal } from '@angular/core';
import type { ApiError } from './api-error.js';

interface Aviso {
  readonly id: number;
  readonly mensaje: string;
}

@Injectable({ providedIn: 'root' })
export class AvisosService {
  private readonly actual = signal<Aviso | null>(null);
  private readonly vistos = new WeakSet<ApiError>();
  private ultimo = { mensaje: '', instante: 0 };
  private secuencia = 0;
  readonly lista = computed(() => {
    const aviso = this.actual();
    return aviso ? [aviso] : [];
  });

  mostrar(error: ApiError): void {
    if (this.vistos.has(error)) return;
    this.vistos.add(error);
    const ahora = Date.now();
    if (this.ultimo.mensaje === error.message && ahora - this.ultimo.instante < 1000) return;
    this.ultimo = { mensaje: error.message, instante: ahora };
    this.actual.set({ id: ++this.secuencia, mensaje: error.message });
  }

  mostrarMensaje(mensaje: string, opciones?: { duracionMs?: number }): void {
    const ahora = Date.now();
    if (this.ultimo.mensaje === mensaje && ahora - this.ultimo.instante < 1000) return;
    this.ultimo = { mensaje, instante: ahora };
    const id = ++this.secuencia;
    this.actual.set({ id, mensaje });
    // Los avisos informativos se retiran solos; los errores piden cierre manual.
    const duracion = opciones?.duracionMs ?? 0;
    if (duracion > 0) {
      const esperado = id;
      setTimeout(() => {
        if (this.actual()?.id === esperado) this.actual.set(null);
      }, duracion);
    }
  }

  cerrar(id: number): void {
    if (this.actual()?.id === id) this.actual.set(null);
  }
}
