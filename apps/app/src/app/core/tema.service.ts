import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { PreferenciasNativasService } from './preferencias-nativas.service.js';
import { BarraEstadoService } from './barra-estado.service.js';

export type PreferenciaTema = 'sistema' | 'claro' | 'oscuro';
const CLAVE_TEMA = 'nu-tema';

function preferenciaValida(valor: unknown): PreferenciaTema {
  return valor === 'claro' || valor === 'oscuro' ? valor : 'sistema';
}

@Injectable({ providedIn: 'root' })
export class TemaService {
  private readonly documento = inject(DOCUMENT);
  private readonly nativas = inject(PreferenciasNativasService);
  private readonly barra = inject(BarraEstadoService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly ventana = this.documento.defaultView;
  // jsdom (pruebas) no implementa matchMedia: se protege la consulta.
  private readonly sistema =
    typeof this.ventana?.matchMedia === 'function'
      ? this.ventana.matchMedia('(prefers-color-scheme: dark)')
      : undefined;
  private readonly valor = signal<PreferenciaTema>('sistema');
  private readonly error = signal('');
  private readonly oscuroActual = signal(false);
  private iniciado = false;
  readonly preferencia = this.valor.asReadonly();
  readonly oscuro = this.oscuroActual.asReadonly();
  readonly aviso = this.error.asReadonly();

  alternar(): void {
    this.cambiar(this.oscuroActual() ? 'claro' : 'oscuro');
  }

  iniciar(): void {
    if (this.iniciado) return;
    this.iniciado = true;
    try {
      this.valor.set(preferenciaValida(this.ventana?.localStorage.getItem(CLAVE_TEMA)));
    } catch {
      this.valor.set('sistema');
    }
    this.aplicar();

    const cambioSistema = () => {
      if (this.valor() === 'sistema') this.aplicar();
    };
    const cambioDispositivo = (evento: StorageEvent) => {
      if (evento.key !== CLAVE_TEMA && evento.key !== null) return;
      this.valor.set(preferenciaValida(evento.newValue));
      this.error.set('');
      this.aplicar();
    };
    this.sistema?.addEventListener('change', cambioSistema);
    this.ventana?.addEventListener('storage', cambioDispositivo);
    this.destroyRef.onDestroy(() => {
      this.sistema?.removeEventListener('change', cambioSistema);
      this.ventana?.removeEventListener('storage', cambioDispositivo);
    });
  }

  cambiar(valor: unknown): void {
    this.valor.set(preferenciaValida(valor));
    this.error.set('');
    try {
      this.ventana?.localStorage.setItem(CLAVE_TEMA, this.valor());
      void this.nativas
        .guardar(CLAVE_TEMA, this.valor())
        .catch(() =>
          this.error.set('No se pudo guardar el tema del dispositivo. Vuelve a intentar.'),
        );
    } catch {
      this.error.set(
        'No se pudo guardar el tema en este dispositivo. Se usará hasta cerrar esta página.',
      );
    }
    this.aplicar();
  }

  private aplicar(): void {
    const oscuro =
      this.valor() === 'oscuro' || (this.valor() === 'sistema' && this.sistema?.matches === true);
    this.oscuroActual.set(oscuro);
    const raiz = this.documento.documentElement;
    raiz.classList.toggle('ion-palette-dark', oscuro);
    raiz.style.colorScheme = oscuro ? 'dark' : 'light';
    this.documento
      .querySelector('link[rel="icon"]')
      ?.setAttribute('href', oscuro ? '/favicon-dark.svg' : '/favicon.svg');
    void this.barra.actualizar(oscuro);
    const fondo = this.ventana?.getComputedStyle(raiz).getPropertyValue('--nu-bg').trim();
    if (fondo)
      this.documento.querySelector('meta[name="theme-color"]')?.setAttribute('content', fondo);
  }
}
