import type { ResultadoMotorSync } from './motor-sync.js';

export type DisparadorSync = 'apertura' | 'primer-plano' | 'conexion' | 'cambio' | 'manual';
export type EstadoProgramadorSync =
  'inactivo' | 'esperando' | 'esperando-turno' | 'sincronizando' | 'detenido';
export type BloqueoSync = (signal: AbortSignal, accion: () => Promise<void>) => Promise<void>;
export interface SuperficieBloqueoSync {
  request(
    nombre: string,
    opciones: { mode: 'exclusive'; signal: AbortSignal },
    accion: () => Promise<void>,
  ): Promise<void>;
}
export interface EntornoProgramadorSync {
  disponible(): boolean;
  bloquear: BloqueoSync;
  ejecutar(vigente: () => boolean): Promise<ResultadoMotorSync>;
  estado?(estado: EstadoProgramadorSync): void;
  resultado?(resultado: ResultadoMotorSync): void;
  fallo?(tipo: 'coordinacion' | 'ejecucion'): void;
}

/** Mismo nombre en todas las pestañas; nunca incorpora ids ni datos personales. */
export function crearBloqueoWebSync(
  locks: SuperficieBloqueoSync | undefined = globalThis.navigator?.locks,
): BloqueoSync {
  return async (signal, accion) => {
    if (!locks) throw new Error('No se pudo coordinar la sincronización entre pestañas.');
    await locks.request('nucleo-sync-v1', { mode: 'exclusive', signal }, async () => {
      if (!signal.aborted) await accion();
    });
  };
}

const AGRUPACION_CAMBIOS_MS = 2000;
/** Tras un ciclo completo, los disparadores ambientales (apertura, primer plano, conexion) esperan. */
const PAUSA_CICLOS_MS = 15_000;

/** Sin polling: consume disparadores, espera resultados y programa solo trabajo solicitado. */
export class ProgramadorSync {
  private temporizador: ReturnType<typeof setTimeout> | undefined;
  private enCurso: Promise<void> | null = null;
  private control: AbortController | null = null;
  private revision = 0;
  private destruido = false;
  private detenido = false;
  private urgente = false;
  private cambioPara: number | null = null;
  private noAntesDe = 0;
  private pausaHasta = 0;
  constructor(private readonly entorno: EntornoProgramadorSync) {}

  solicitar(disparador: DisparadorSync): void {
    if (this.destruido || !this.entorno.disponible()) return;
    if (disparador === 'manual') this.detenido = false;
    if (this.detenido) return;
    // Una pestaña que vuelve al frente puede tener un ciclo válido en curso.
    if (disparador === 'primer-plano' && this.control && !this.control.signal.aborted) return;
    if (disparador !== 'cambio' && disparador !== 'manual' && performance.now() < this.pausaHasta)
      // Apertura, primer plano y conexion llegan en rafagas: dentro de la pausa
      // ambiental colapsan en nada; el trabajo del usuario nunca espera esa pausa
      // (la espera del servidor, noAntesDe, si la respeta todo disparador).
      return;
    if (disparador === 'cambio') this.cambioPara = performance.now() + AGRUPACION_CAMBIOS_MS;
    else this.urgente = true;
    this.programar();
  }

  /** Cancela timers/espera de bloqueo e invalida la red en curso, sin esperar a que responda. */
  pausar(): void {
    this.revision++;
    this.retirarTemporizador();
    this.control?.abort();
    this.urgente = false;
    this.cambioPara = null;
    this.entorno.estado?.('inactivo');
  }

  /** Tras comprobar de nuevo el contexto; conserva el mínimo de espera impuesto por el servidor. */
  reanudar(disparador: DisparadorSync = 'apertura'): void {
    if (this.destruido) return;
    this.detenido = false;
    this.solicitar(disparador);
  }

  destruir(): void {
    if (this.destruido) return;
    this.destruido = true;
    this.pausar();
  }

  private retirarTemporizador(): void {
    if (this.temporizador !== undefined) clearTimeout(this.temporizador);
    this.temporizador = undefined;
  }

  private programar(): void {
    if (this.destruido || this.detenido || this.enCurso || !this.entorno.disponible()) return;
    if (!this.urgente && this.cambioPara === null) return;
    this.retirarTemporizador();
    const fecha = Math.max(
      this.urgente ? performance.now() : (this.cambioPara ?? performance.now()),
      this.noAntesDe,
    );
    this.entorno.estado?.('esperando');
    this.temporizador = setTimeout(
      () => {
        this.temporizador = undefined;
        if (this.destruido || this.detenido || !this.entorno.disponible()) return;
        this.urgente = false;
        this.cambioPara = null;
        const revision = this.revision;
        const control = (this.control = new AbortController());
        const vigente = () =>
          !this.destruido &&
          revision === this.revision &&
          !control.signal.aborted &&
          this.entorno.disponible();
        this.entorno.estado?.('esperando-turno');
        const ciclo = this.ejecutar(control, vigente).finally(() => {
          if (this.control === control) this.control = null;
          this.enCurso = null;
          this.programar();
        });
        this.enCurso = ciclo;
      },
      Math.max(0, Math.ceil(fecha - performance.now())),
    );
  }

  private async ejecutar(control: AbortController, vigente: () => boolean): Promise<void> {
    let dentro = false;
    try {
      await this.entorno.bloquear(control.signal, async () => {
        if (!vigente()) return;
        dentro = true;
        this.entorno.estado?.('sincronizando');
        const resultado = await this.entorno.ejecutar(vigente);
        if (!vigente()) return;
        this.entorno.resultado?.(resultado);
        if (resultado.estado === 'completo') {
          // Pausa ambiental: colapsa las rafagas de apertura, primer plano y
          // conexion. La continuacion de un push grande re-enciende inmediato.
          if (!resultado.continuar) this.pausaHasta = performance.now() + PAUSA_CICLOS_MS;
          if (resultado.continuar) this.urgente = true;
          this.entorno.estado?.('inactivo');
        } else if (resultado.estado === 'fallo' || resultado.estado === 'limitado') {
          const espera = resultado.reintentar_ms;
          if (espera !== null && Number.isFinite(espera) && espera > 0) {
            this.noAntesDe = performance.now() + espera;
            this.urgente = true;
          } else this.detener();
        } else this.detener();
      });
    } catch {
      if (!vigente()) return;
      this.detener();
      this.entorno.fallo?.(dentro ? 'ejecucion' : 'coordinacion');
    }
  }

  private detener(): void {
    this.detenido = true;
    this.urgente = false;
    this.cambioPara = null;
    this.entorno.estado?.('detenido');
  }
}
