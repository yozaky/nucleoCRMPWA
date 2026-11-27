import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { PreferenciasNativasService } from './preferencias-nativas.service.js';
import { BarraEstadoService } from './barra-estado.service.js';

export type PreferenciaTema = 'sistema' | 'claro' | 'oscuro' | 'amoled';
export type AcentoTema = 'blue' | 'fintech' | 'mono';
export type FondoModulo = 'punteado' | 'glass';

export interface PersonalizacionOneUi {
  fondo: FondoModulo;
  matiz: number;
  matizPersonalizado: boolean;
  radio: number;
  escalaTexto: number;
  blur: number;
  transparencia: number;
  reducirAnimaciones: boolean;
}

export const PERSONALIZACION_ONE_UI_DEFECTO: PersonalizacionOneUi = {
  fondo: 'punteado',
  matiz: 258,
  matizPersonalizado: false,
  radio: 28,
  escalaTexto: 100,
  blur: 28,
  transparencia: 68,
  reducirAnimaciones: false,
};

export const MATICES_ONE_UI = [258, 25, 145, 300, 80, 200, 350, 180] as const;

const CLAVE_TEMA = 'nu-tema';
const CLAVE_ACENTO = 'nu-acento';
const CLAVE_ONEUI = 'nu-oneui-cfg';

function preferenciaValida(valor: unknown): PreferenciaTema {
  return valor === 'claro' || valor === 'oscuro' || valor === 'amoled' ? valor : 'sistema';
}

function acentoValido(valor: unknown): AcentoTema {
  return valor === 'fintech' || valor === 'mono' ? valor : 'blue';
}

function limitarEntero(valor: unknown, min: number, max: number, defecto: number): number {
  const numero = typeof valor === 'number' ? valor : Number(valor);
  if (!Number.isFinite(numero)) return defecto;
  return Math.max(min, Math.min(max, Math.round(numero)));
}

function leerPersonalizacion(bruto: string | null | undefined): PersonalizacionOneUi {
  if (!bruto) return { ...PERSONALIZACION_ONE_UI_DEFECTO };
  try {
    const d = JSON.parse(bruto) as Partial<PersonalizacionOneUi> | null;
    if (!d || typeof d !== 'object') return { ...PERSONALIZACION_ONE_UI_DEFECTO };
    return {
      fondo: d.fondo === 'glass' ? 'glass' : 'punteado',
      matiz: limitarEntero(d.matiz, 0, 360, PERSONALIZACION_ONE_UI_DEFECTO.matiz),
      matizPersonalizado: d.matizPersonalizado === true,
      radio: limitarEntero(d.radio, 12, 40, PERSONALIZACION_ONE_UI_DEFECTO.radio),
      escalaTexto: limitarEntero(
        d.escalaTexto,
        90,
        130,
        PERSONALIZACION_ONE_UI_DEFECTO.escalaTexto,
      ),
      blur: limitarEntero(d.blur, 0, 48, PERSONALIZACION_ONE_UI_DEFECTO.blur),
      transparencia: limitarEntero(
        d.transparencia,
        20,
        100,
        PERSONALIZACION_ONE_UI_DEFECTO.transparencia,
      ),
      reducirAnimaciones: d.reducirAnimaciones === true,
    };
  } catch {
    return { ...PERSONALIZACION_ONE_UI_DEFECTO };
  }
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
  private readonly acentoValor = signal<AcentoTema>('blue');
  private readonly personalizacionValor = signal<PersonalizacionOneUi>({
    ...PERSONALIZACION_ONE_UI_DEFECTO,
  });
  private readonly error = signal('');
  private readonly oscuroActual = signal(false);
  private iniciado = false;
  readonly preferencia = this.valor.asReadonly();
  readonly acento = this.acentoValor.asReadonly();
  readonly personalizacion = this.personalizacionValor.asReadonly();
  readonly oscuro = this.oscuroActual.asReadonly();
  readonly amoled = computed(() => this.valor() === 'amoled');
  readonly aviso = this.error.asReadonly();

  alternar(): void {
    this.cambiar(this.oscuroActual() ? 'claro' : 'oscuro');
  }

  cambiarAcento(valor: unknown): void {
    const elegido = acentoValido(valor);
    this.acentoValor.set(elegido);
    const matizPreset = elegido === 'fintech' ? 158 : elegido === 'mono' ? 240 : 258;
    this.personalizacionValor.update((actual) => ({
      ...actual,
      matiz: matizPreset,
      matizPersonalizado: false,
    }));
    try {
      this.ventana?.localStorage.setItem(CLAVE_ACENTO, elegido);
      this.ventana?.localStorage.setItem(CLAVE_ONEUI, JSON.stringify(this.personalizacionValor()));
    } catch {
      // Sin almacenamiento disponible.
    }
    this.aplicar();
  }

  actualizarPersonalizacion(cambios: Partial<PersonalizacionOneUi>): void {
    const siguiente = leerPersonalizacion(
      JSON.stringify({ ...this.personalizacionValor(), ...cambios }),
    );
    this.personalizacionValor.set(siguiente);
    try {
      this.ventana?.localStorage.setItem(CLAVE_ONEUI, JSON.stringify(siguiente));
    } catch {
      // Sin almacenamiento disponible.
    }
    this.aplicar();
  }

  cambiarMatiz(matiz: number): void {
    this.actualizarPersonalizacion({ matiz, matizPersonalizado: true });
  }

  restablecerPersonalizacion(): void {
    this.valor.set('sistema');
    this.acentoValor.set('blue');
    this.personalizacionValor.set({ ...PERSONALIZACION_ONE_UI_DEFECTO });
    try {
      this.ventana?.localStorage.removeItem(CLAVE_TEMA);
      this.ventana?.localStorage.removeItem(CLAVE_ACENTO);
      this.ventana?.localStorage.removeItem(CLAVE_ONEUI);
    } catch {
      // Sin almacenamiento disponible.
    }
    this.aplicar();
  }

  iniciar(): void {
    if (this.iniciado) return;
    this.iniciado = true;
    try {
      this.valor.set(preferenciaValida(this.ventana?.localStorage.getItem(CLAVE_TEMA)));
      this.acentoValor.set(acentoValido(this.ventana?.localStorage.getItem(CLAVE_ACENTO)));
      this.personalizacionValor.set(
        leerPersonalizacion(this.ventana?.localStorage.getItem(CLAVE_ONEUI)),
      );
    } catch {
      this.valor.set('sistema');
      this.acentoValor.set('blue');
      this.personalizacionValor.set({ ...PERSONALIZACION_ONE_UI_DEFECTO });
    }
    this.aplicar();

    const cambioSistema = () => {
      if (this.valor() === 'sistema') this.aplicar();
    };
    const cambioDispositivo = (evento: StorageEvent) => {
      if (evento.key === CLAVE_ONEUI) {
        this.personalizacionValor.set(leerPersonalizacion(evento.newValue));
        this.aplicar();
        return;
      }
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
    const amoled = this.valor() === 'amoled';
    const oscuro =
      amoled ||
      this.valor() === 'oscuro' ||
      (this.valor() === 'sistema' && this.sistema?.matches === true);
    this.oscuroActual.set(oscuro);
    const raiz = this.documento.documentElement;
    raiz.classList.toggle('ion-palette-dark', oscuro);
    raiz.classList.toggle('ion-palette-amoled', amoled);
    raiz.dataset['theme'] = amoled ? 'amoled' : oscuro ? 'dark' : 'light';
    raiz.style.colorScheme = oscuro ? 'dark' : 'light';

    if (this.acentoValor() === 'blue') {
      delete raiz.dataset['acento'];
    } else {
      raiz.dataset['acento'] = this.acentoValor();
    }

    const cfg = this.personalizacionValor();
    raiz.dataset['fondo'] = cfg.fondo;
    if (cfg.matizPersonalizado) {
      raiz.dataset['nuHuePersonalizado'] = 'true';
    } else {
      delete raiz.dataset['nuHuePersonalizado'];
    }
    raiz.style.setProperty('--oui-hue', String(cfg.matiz));
    raiz.style.setProperty('--oui-r', `${cfg.radio}px`);
    raiz.style.setProperty('--oui-rc', `${Math.max(8, Math.round(cfg.radio * 0.72))}px`);
    raiz.style.setProperty('--oui-blur', `${cfg.blur}px`);
    raiz.style.setProperty('--oui-glass-alpha', (cfg.transparencia / 100).toFixed(2));
    if (cfg.escalaTexto === 100) {
      raiz.style.removeProperty('font-size');
    } else {
      raiz.style.fontSize = `${cfg.escalaTexto}%`;
    }
    if (cfg.reducirAnimaciones) {
      raiz.dataset['motion'] = 'reduced';
    } else {
      delete raiz.dataset['motion'];
    }

    this.documento
      .querySelector('link[rel="icon"]')
      ?.setAttribute('href', oscuro ? '/favicon-dark.svg' : '/favicon.svg');
    void this.barra.actualizar(oscuro);
    const fondo = this.ventana?.getComputedStyle(raiz).getPropertyValue('--nu-bg').trim();
    if (fondo)
      this.documento.querySelector('meta[name="theme-color"]')?.setAttribute('content', fondo);
  }
}
