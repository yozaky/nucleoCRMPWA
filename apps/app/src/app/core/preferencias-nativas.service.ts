import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, InjectionToken, inject } from '@angular/core';
import type { PreferencesPlugin } from '@capacitor/preferences';
import { ES_NATIVO } from './refresh-store.js';

type Clave = 'nu-tema' | 'nu-preferencias';
export const CARGAR_PREFERENCIAS_NATIVAS = new InjectionToken<
  (() => Promise<Pick<PreferencesPlugin, 'get' | 'set'>>) | null
>('Preferencias nativas', {
  factory: () =>
    inject(ES_NATIVO)
      ? async () => {
          const { Preferences } = await import('@capacitor/preferences');
          return {
            get: (opciones) => Preferences.get(opciones),
            set: (opciones) => Preferences.set(opciones),
          };
        }
      : null,
});

function normalizar(clave: Clave, valor: string | null): string | null {
  if (!valor || valor.length > 512) return null;
  if (clave === 'nu-tema') return ['sistema', 'claro', 'oscuro'].includes(valor) ? valor : null;
  try {
    const datos: unknown = JSON.parse(valor);
    if (
      !datos ||
      typeof datos !== 'object' ||
      !('texto' in datos) ||
      !('ahorro_datos' in datos) ||
      (datos.texto !== 'normal' && datos.texto !== 'grande') ||
      typeof datos.ahorro_datos !== 'boolean'
    )
      return null;
    return JSON.stringify({ texto: datos.texto, ahorro_datos: datos.ahorro_datos });
  } catch {
    return null;
  }
}

async function acotar<T>(promesa: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promesa,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Preferencias no disponibles.')), 1200);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

@Injectable({ providedIn: 'root' })
export class PreferenciasNativasService {
  private readonly cargar = inject(CARGAR_PREFERENCIAS_NATIVAS);
  private readonly ventana = inject(DOCUMENT).defaultView;
  private plugin: ReturnType<NonNullable<typeof this.cargar>> | undefined;
  private cola = Promise.resolve();
  private readonly revisiones = { 'nu-tema': 0, 'nu-preferencias': 0 };
  private destruido = false;
  private iniciada = false;
  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
    });
  }

  private obtener() {
    if (!this.cargar) throw new Error('Preferencias no disponibles.');
    this.plugin ??= this.cargar().catch(() => {
      this.plugin = undefined;
      throw new Error('Preferencias no disponibles.');
    });
    return this.plugin;
  }

  async restaurar(): Promise<void> {
    if (!this.cargar || this.iniciada || this.destruido) return;
    this.iniciada = true;
    const revisiones = { ...this.revisiones };
    const claves: Clave[] = ['nu-tema', 'nu-preferencias'];
    try {
      const valores = await acotar(
        (async () => {
          const plugin = await this.obtener();
          return Promise.all(claves.map((clave) => plugin.get({ key: clave })));
        })(),
      );
      for (const [i, clave] of claves.entries()) {
        if (this.destruido || this.revisiones[clave] !== revisiones[clave]) continue;
        const valor = normalizar(clave, valores[i]?.value ?? null);
        if (valor !== null) this.ventana?.localStorage.setItem(clave, valor);
      }
    } catch {
      // El espejo local mantiene el arranque disponible aunque falle el plugin.
    }
  }

  async guardar(clave: Clave, valor: string): Promise<void> {
    if (!this.cargar || this.destruido) return;
    const normalizado = normalizar(clave, valor);
    if (normalizado === null) throw new Error('Preferencia no válida.');
    this.revisiones[clave]++;
    this.cola = this.cola
      .catch(() => undefined)
      .then(async () => {
        const plugin = await this.obtener();
        if (!this.destruido) await plugin.set({ key: clave, value: normalizado });
      });
    // La cola real conserva el orden aunque una llamada tarde más que el aviso.
    await acotar(this.cola);
  }
}
