import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { ES_NATIVO } from './refresh-store.js';

interface EventoInstalacion extends Event {
  prompt(): Promise<void | { outcome: 'accepted' | 'dismissed' }>;
  readonly userChoice?: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

@Injectable({ providedIn: 'root' })
export class InstalacionPwaService {
  private readonly ventana = inject(DOCUMENT).defaultView;
  private readonly nativo = inject(ES_NATIVO);
  private readonly destroyRef = inject(DestroyRef);
  private evento: EventoInstalacion | null = null;
  private iniciado = false;
  private readonly disponible = signal(false);
  private readonly instalada = signal(false);
  readonly instalando = signal(false);
  readonly aviso = signal('');
  readonly iphone = computed(
    () =>
      !this.nativo &&
      !this.instalada() &&
      /iPhone|iPod/i.test(this.ventana?.navigator.userAgent ?? ''),
  );
  readonly puedeInstalar = computed(() => !this.nativo && !this.instalada() && this.disponible());

  iniciar(): void {
    if (this.iniciado || this.nativo || !this.ventana) return;
    this.iniciado = true;
    const modo = this.ventana.matchMedia('(display-mode: standalone)');
    const comprobar = () => {
      const navegador = this.ventana?.navigator as
        (Navigator & { standalone?: boolean }) | undefined;
      this.instalada.set(modo.matches || navegador?.standalone === true);
      if (this.instalada()) {
        this.evento = null;
        this.disponible.set(false);
        this.aviso.set('');
      }
    };
    const capturar = (evento: Event) => {
      if (!('prompt' in evento) || typeof evento.prompt !== 'function') return;
      evento.preventDefault();
      this.evento = evento as EventoInstalacion;
      this.disponible.set(true);
    };
    const instalada = () => {
      this.instalada.set(true);
      this.evento = null;
      this.disponible.set(false);
      this.aviso.set('');
    };
    comprobar();
    this.ventana.addEventListener('beforeinstallprompt', capturar);
    this.ventana.addEventListener('appinstalled', instalada);
    modo.addEventListener('change', comprobar);
    this.destroyRef.onDestroy(() => {
      this.ventana?.removeEventListener('beforeinstallprompt', capturar);
      this.ventana?.removeEventListener('appinstalled', instalada);
      modo.removeEventListener('change', comprobar);
      this.evento = null;
    });
  }

  async instalar(): Promise<void> {
    if (!this.puedeInstalar() || this.instalando() || !this.evento) return;
    const evento = this.evento;
    this.evento = null;
    this.disponible.set(false);
    this.instalando.set(true);
    this.aviso.set('');
    try {
      const resultado = (await evento.prompt()) ?? (await evento.userChoice);
      if (this.instalada()) return;
      this.aviso.set(
        resultado?.outcome === 'accepted'
          ? 'El navegador está preparando la instalación.'
          : 'Puedes instalar Núcleo después desde el menú del navegador.',
      );
    } catch {
      this.aviso.set('No se pudo abrir la instalación. Inténtalo desde el menú del navegador.');
    } finally {
      this.instalando.set(false);
    }
  }
}
