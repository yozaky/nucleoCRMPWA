import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { RedService } from './red.service.js';
import { ES_NATIVO } from './refresh-store.js';
import { PreferenciasNativasService } from './preferencias-nativas.service.js';

export type TamanoTexto = 'normal' | 'grande';
export const CLAVE_PREFERENCIAS = 'nu-preferencias';
interface Preferencias {
  texto: TamanoTexto;
  ahorro_datos: boolean;
}
interface Conexion extends EventTarget {
  type?: string;
}

function leerPreferencias(valor: string | null): Preferencias {
  try {
    const datos: unknown = JSON.parse(valor ?? 'null');
    if (typeof datos === 'object' && datos !== null)
      return {
        texto: 'texto' in datos && datos.texto === 'grande' ? 'grande' : 'normal',
        ahorro_datos: 'ahorro_datos' in datos && datos.ahorro_datos === true,
      };
  } catch {
    // Una preferencia dañada usa los valores por omisión.
  }
  return { texto: 'normal', ahorro_datos: false };
}

@Injectable({ providedIn: 'root' })
export class PreferenciasService {
  private readonly documento = inject(DOCUMENT);
  private readonly nativas = inject(PreferenciasNativasService);
  private readonly ventana = this.documento.defaultView;
  private readonly destroyRef = inject(DestroyRef);
  private readonly valor = signal<Preferencias>({ texto: 'normal', ahorro_datos: false });
  private readonly error = signal('');
  private readonly tipoConexion = signal<string | undefined>(undefined);
  private readonly redNativa = inject(ES_NATIVO) ? inject(RedService) : null;
  private readonly conexionActual = computed(
    () => this.redNativa?.tipoConexion() ?? this.tipoConexion(),
  );
  private iniciado = false;
  readonly texto = computed(() => this.valor().texto);
  readonly ahorroDatos = computed(() => this.valor().ahorro_datos);
  readonly aviso = this.error.asReadonly();
  /** T4/T6 usarán esta política antes de descargar automáticamente fotos o archivos. */
  readonly permiteDescargaAutomatica = computed(
    () =>
      !this.ahorroDatos() ||
      this.conexionActual() === 'wifi' ||
      this.conexionActual() === 'ethernet',
  );

  iniciar(): void {
    if (this.iniciado) return;
    this.iniciado = true;
    try {
      this.valor.set(
        leerPreferencias(this.ventana?.localStorage.getItem(CLAVE_PREFERENCIAS) ?? null),
      );
    } catch {
      // El bloqueo del almacenamiento no impide usar la app.
    }
    this.aplicar();
    const sincronizar = (evento: StorageEvent) => {
      if (evento.key !== CLAVE_PREFERENCIAS && evento.key !== null) return;
      this.valor.set(leerPreferencias(evento.newValue));
      this.error.set('');
      this.aplicar();
    };
    const navegador = this.ventana?.navigator as
      (Navigator & { connection?: Conexion }) | undefined;
    const conexion = navegador?.connection;
    const actualizarConexion = () => this.tipoConexion.set(conexion?.type);
    actualizarConexion();
    conexion?.addEventListener('change', actualizarConexion);
    this.ventana?.addEventListener('storage', sincronizar);
    this.destroyRef.onDestroy(() => {
      conexion?.removeEventListener('change', actualizarConexion);
      this.ventana?.removeEventListener('storage', sincronizar);
    });
  }

  cambiarTexto(texto: unknown): void {
    if (texto !== 'normal' && texto !== 'grande') return;
    this.guardar({ ...this.valor(), texto });
  }

  cambiarAhorro(ahorro: boolean): void {
    this.guardar({ ...this.valor(), ahorro_datos: ahorro });
  }

  private guardar(preferencias: Preferencias): void {
    this.valor.set(preferencias);
    this.error.set('');
    try {
      this.ventana?.localStorage.setItem(CLAVE_PREFERENCIAS, JSON.stringify(preferencias));
      void this.nativas
        .guardar(CLAVE_PREFERENCIAS, JSON.stringify(preferencias))
        .catch(() =>
          this.error.set(
            'No se pudieron guardar las preferencias del dispositivo. Vuelve a intentar.',
          ),
        );
    } catch {
      this.error.set(
        'No se pudieron guardar las preferencias en este dispositivo. Se usarán hasta cerrar esta página.',
      );
    }
    this.aplicar();
  }

  private aplicar(): void {
    this.documento.documentElement.dataset['nuTexto'] = this.texto();
  }
}
