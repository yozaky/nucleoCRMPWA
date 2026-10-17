import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SwUpdate } from '@angular/service-worker';
import { ES_NATIVO } from './refresh-store.js';

/** T3/T4 conectarán las escrituras pendientes y los formularios antes de recargar. */
export const PERMITIR_RECARGA_PWA = new InjectionToken<() => Promise<boolean>>(
  'PERMITIR_RECARGA_PWA',
  { factory: () => async () => true },
);
export const RECARGAR_PWA = new InjectionToken<() => void>('RECARGAR_PWA', {
  factory: () => {
    const documento = inject(DOCUMENT);
    return () => documento.location.reload();
  },
});

@Injectable({ providedIn: 'root' })
export class ActualizacionPwaService {
  private readonly sw = inject(SwUpdate);
  private readonly permitir = inject(PERMITIR_RECARGA_PWA);
  private readonly recargarPagina = inject(RECARGAR_PWA);
  private readonly documento = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private comprobando = false;
  private contador = 0;
  private readonly aviso = signal<{ id: number; mensaje: string } | null>(null);
  readonly avisos = computed(() => {
    const aviso = this.aviso();
    return aviso ? [aviso] : [];
  });
  readonly recargando = signal(false);

  constructor() {
    if (inject(ES_NATIVO) || !this.sw.isEnabled) return;
    this.sw.versionUpdates.pipe(takeUntilDestroyed()).subscribe((evento) => {
      if (evento.type === 'VERSION_READY')
        this.abrir('Hay una versión nueva. Guarda tus cambios antes de recargar.');
    });
    this.sw.unrecoverable.pipe(takeUntilDestroyed()).subscribe(() => {
      this.abrir(
        'Se necesita recargar Núcleo para continuar. Guarda tus cambios antes de recargar.',
      );
    });
    const comprobar = () => {
      if (this.documento.visibilityState !== 'visible' || this.comprobando) return;
      this.comprobando = true;
      void this.sw
        .checkForUpdate()
        .catch(() => {})
        .finally(() => {
          this.comprobando = false;
        });
    };
    this.documento.addEventListener('visibilitychange', comprobar);
    this.documento.defaultView?.addEventListener('online', comprobar);
    this.destroyRef.onDestroy(() => {
      this.documento.removeEventListener('visibilitychange', comprobar);
      this.documento.defaultView?.removeEventListener('online', comprobar);
    });
  }

  private abrir(mensaje: string): void {
    this.aviso.set({ id: ++this.contador, mensaje });
  }

  posponer(id: number): void {
    if (this.aviso()?.id === id) this.aviso.set(null);
  }

  async recargar(): Promise<void> {
    if (this.recargando()) return;
    const aviso = this.aviso();
    if (!aviso) return;
    this.recargando.set(true);
    try {
      const permitido = await this.permitir();
      if (this.aviso()?.id !== aviso.id) return;
      if (permitido) this.recargarPagina();
      else
        this.aviso.set({
          id: aviso.id,
          mensaje: 'Revisa tus cambios pendientes antes de recargar.',
        });
    } catch {
      if (this.aviso()?.id === aviso.id)
        this.aviso.set({
          id: aviso.id,
          mensaje: 'No se pudo preparar la recarga. Vuelve a intentar.',
        });
    } finally {
      this.recargando.set(false);
    }
  }
}
