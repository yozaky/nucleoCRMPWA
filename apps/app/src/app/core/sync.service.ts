import { DOCUMENT } from '@angular/common';
import { ActividadNativaService } from './actividad-nativa.service.js';
import {
  DestroyRef,
  Injectable,
  InjectionToken,
  Injector,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import type { AmbitoDatosSesion, DatosSesion } from '../data/datos-sesion.js';
import { AccesoService } from './acceso.service.js';
import { AvisosService } from './avisos.service.js';
import { ApiError, normalizarErrorApi } from './api-error.js';
import { DatosDispositivoService } from './datos-dispositivo.service.js';
import type {
  DetalleCicloSync,
  FaseSync,
  MotorSync,
  ProgresoDescargaSync,
  ResultadoMotorSync,
} from './motor-sync.js';
import {
  ProgramadorSync,
  type DisparadorSync,
  type EstadoProgramadorSync,
} from './programador-sync.js';
import { RedService } from './red.service.js';
import type { ResumenColaSync } from './runtime-sync.js';
import { SessionService } from './session.service.js';
import { BLOQUEO_SYNC } from './superficie-sync.js';
import { TransporteHttpSync } from './transporte-sync.js';

type ModuloSync = typeof import('./runtime-sync.js');
export const CARGAR_RUNTIME_SYNC = new InjectionToken<() => Promise<ModuloSync>>(
  'CARGAR_RUNTIME_SYNC',
  {
    factory: () => () => import('./runtime-sync.js'),
  },
);
interface MotorEnAmbito {
  readonly ambito: AmbitoDatosSesion;
  readonly generacion: number;
  vigente: (() => boolean) | null;
  motor: MotorSync | null;
}
type Motivo = 'sesion' | 'apertura' | 'conexion' | 'primer-plano' | 'manual' | 'cambio';

/** Enlace de eventos/sesión. Las tablas y el motor se cargan cuando existe una cuenta local. */
@Injectable({ providedIn: 'root' })
export class SyncService {
  private readonly documento = inject(DOCUMENT);
  private readonly actividad = inject(ActividadNativaService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly sesion = inject(SessionService);
  private readonly acceso = inject(AccesoService);
  private readonly red = inject(RedService);
  private readonly avisos = inject(AvisosService);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly cargar = inject(CARGAR_RUNTIME_SYNC);
  private readonly transporte = inject(TransporteHttpSync);
  private readonly programador = new ProgramadorSync({
    bloquear: inject(BLOQUEO_SYNC),
    disponible: () => this.disponible(),
    ejecutar: (vigente) => this.ejecutar(vigente),
    estado: (estado) => this.estadoInterno.set(estado),
    resultado: (resultado) => {
      this.resultadoInterno.set(resultado);
      this.confirmarDescarga(resultado);
    },
    fallo: (tipo) =>
      this.fallar(tipo === 'coordinacion' ? 'COORDINACION_NO_DISPONIBLE' : 'ALMACEN_NO_DISPONIBLE'),
  });
  private readonly estadoInterno = signal<EstadoProgramadorSync>('inactivo');
  private readonly faseInterna = signal<FaseSync>('inactivo');
  private readonly colaInterna = signal<ResumenColaSync | null>(null);
  private readonly resultadoInterno = signal<ResultadoMotorSync | null>(null);
  private readonly progresoInterno = signal<ProgresoDescargaSync | null>(null);
  private readonly detalleInterno = signal<DetalleCicloSync | null>(null);
  private readonly errorInterno = signal<ApiError | null>(null);
  private readonly descargaAplicadaInterna = signal(0);
  readonly estado = this.estadoInterno.asReadonly();
  readonly fase = this.faseInterna.asReadonly();
  readonly cola = this.colaInterna.asReadonly();
  readonly resultado = this.resultadoInterno.asReadonly();
  readonly descargaAplicada = this.descargaAplicadaInterna.asReadonly();
  readonly error = this.errorInterno.asReadonly();
  /** Página y cambios recibidos en la descarga en curso; nulo fuera de ella. */
  readonly progreso = this.progresoInterno.asReadonly();
  /** Detalle por etapas y conteos del ciclo actual o más reciente. */
  readonly detalle = this.detalleInterno.asReadonly();
  private readonly persistenciaInterna = signal<boolean | null>(null);
  readonly persistencia = this.persistenciaInterna.asReadonly();
  private iniciado = false;
  private destruido = false;
  private revision = 0;
  private datos: DatosSesion | null = null;
  private modulo: ModuloSync | null = null;
  private carga: Promise<ModuloSync> | null = null;
  private actual: MotorEnAmbito | null = null;
  private retirarCola: (() => void) | null = null;
  private lista = false;
  private habilitado = false;
  private ordenes = new Set<number>();
  private persistenciaSolicitada = false;
  private recuperacion: Promise<void> | null = null;

  iniciar(): void {
    if (this.iniciado || this.destruido) return;
    this.iniciado = true;
    const conectar = () => this.solicitar('conexion');
    const visibilidad = () => {
      if (!this.actividad.activa()) this.pausar();
      else if (this.documento.visibilityState === 'visible') this.solicitar('primer-plano');
    };
    this.documento.defaultView?.addEventListener('online', conectar);
    this.documento.addEventListener('visibilitychange', visibilidad);
    const observacion = effect(
      () => {
        this.sesion.estado();
        this.acceso.sesion();
        this.acceso.local();
        this.red.enLinea();
        untracked(() => {
          void this.revisar('sesion');
        });
      },
      { injector: this.injector },
    );
    this.destroyRef.onDestroy(() => {
      this.destruido = true;
      this.revision++;
      observacion.destroy();
      this.documento.defaultView?.removeEventListener('online', conectar);
      this.documento.removeEventListener('visibilitychange', visibilidad);
      this.retirarAmbito();
      this.programador.destruir();
    });
    void this.revisar('apertura');
  }

  sincronizarAhora(): void {
    this.solicitar('manual');
  }

  private solicitar(motivo: 'conexion' | 'primer-plano' | 'manual' | 'cambio'): void {
    if (!this.iniciado || this.destruido) return;
    if (this.actividad.activa() && this.red.enLinea() && this.sesion.estado() === 'local') {
      // Solo eventos explícitos recuperan auth local; no se reintenta por cada cambio de signal.
      if (!this.recuperacion) {
        this.recuperacion = this.sesion
          .renovar()
          .then(
            () => {},
            async (error: unknown) => {
              if (!this.destruido) this.errorInterno.set(await normalizarErrorApi(error));
            },
          )
          .finally(() => {
            this.recuperacion = null;
            if (!this.destruido) void this.revisar(motivo);
          });
      }
    }
    void this.revisar(motivo);
  }

  /** Un cambio de la cola agrupa 2 s; si la sesión cayó, la recupera antes de programar. */
  private solicitarCambio(): void {
    if (this.actividad.activa() && this.red.enLinea() && this.sesion.estado() === 'local') {
      // La cuenta quedó en local: los disparadores automáticos no pueden
      // sincronizar sin sesión; recuperar antes de descartar el aviso.
      this.solicitar('cambio');
      return;
    }
    this.programador.solicitar('cambio');
  }

  private cuentaPresente(): boolean {
    return this.acceso.sesion() !== null || this.acceso.local() !== null;
  }
  private autorizaRed(): boolean {
    return (
      this.actividad.activa() &&
      this.red.enLinea() &&
      this.acceso.sesion() !== null &&
      this.sesion.tokenActual() !== null &&
      (this.sesion.estado() === 'activa' || this.sesion.estado() === 'restaurando')
    );
  }
  private vigente(actual: MotorEnAmbito): boolean {
    const perfil = this.acceso.sesion()?.perfil ?? this.acceso.local();
    const contexto = actual.ambito.contexto;
    return (
      !this.destruido &&
      this.actual === actual &&
      this.datos?.vigente(actual.ambito) === true &&
      this.sesion.contextoActual() === actual.generacion &&
      perfil?.usuario.id === contexto.usuario_id &&
      perfil.empresa.id === contexto.empresa_id &&
      perfil.membresia.id === contexto.membresia_id
    );
  }
  private disponible(): boolean {
    return this.lista && this.actual !== null && this.vigente(this.actual) && this.autorizaRed();
  }

  private pausar(): void {
    this.habilitado = false;
    this.programador.pausar();
    this.faseInterna.set('inactivo');
    this.progresoInterno.set(null);
  }
  private retirarAmbito(conservarError = false): void {
    this.pausar();
    this.retirarCola?.();
    this.retirarCola = null;
    this.actual = null;
    this.lista = false;
    this.ordenes.clear();
    this.colaInterna.set(null);
    this.resultadoInterno.set(null);
    if (!conservarError) this.errorInterno.set(null);
  }

  private async revisar(motivo: Motivo): Promise<void> {
    const revision = ++this.revision;
    if (this.destruido || !this.cuentaPresente()) {
      this.retirarAmbito();
      return;
    }
    if (!this.autorizaRed()) this.pausar();
    try {
      this.carga ??= this.cargar().catch((error: unknown) => {
        this.carga = null;
        throw error;
      });
      const [datos, modulo] = await Promise.all([this.dispositivo.abrir(), this.carga]);
      if (this.destruido || revision !== this.revision) return;
      this.datos = datos;
      this.modulo = modulo;
      const ambito = datos.actual();
      if (
        ambito !== this.actual?.ambito ||
        this.sesion.contextoActual() !== this.actual?.generacion
      ) {
        this.retirarAmbito(this.acceso.local() !== null);
        if (!ambito) return;
        const actual: MotorEnAmbito = {
          ambito,
          generacion: this.sesion.contextoActual(),
          vigente: null,
          motor: null,
        };
        this.actual = actual;
        if (!this.vigente(actual)) {
          this.retirarAmbito();
          return;
        }
        actual.motor = modulo.crearMotor(datos.base, ambito.contexto, this.transporte, {
          vigente: () => this.vigente(actual) && this.autorizaRed() && actual.vigente?.() === true,
          enLinea: () => this.red.enLinea(),
          permiteEscritura: () => this.acceso.sesion()?.suscripcion.modo === 'escritura',
          fase: (fase) => {
            if (this.vigente(actual) && actual.vigente?.()) this.faseInterna.set(fase);
          },
          progreso: (progreso) => {
            if (this.vigente(actual) && actual.vigente?.()) this.progresoInterno.set(progreso);
          },
          detalle: (detalle) => {
            if (this.vigente(actual) && actual.vigente?.()) this.detalleInterno.set(detalle);
          },
        });
        this.retirarCola = modulo.observarCola(
          datos.base,
          ambito.contexto,
          (resumen) => {
            if (!this.vigente(actual)) return;
            const primera = !this.lista;
            const nueva = resumen.ordenes.some((orden) => !this.ordenes.has(orden));
            this.ordenes = new Set(resumen.ordenes);
            this.lista = true;
            this.colaInterna.set(resumen);
            if (primera) this.activar(motivo);
            else if (nueva) this.solicitarCambio();
          },
          () => {
            if (this.actual === actual) {
              this.retirarAmbito();
              this.fallar('ALMACEN_NO_DISPONIBLE');
            }
          },
        );
      } else this.activar(motivo);
    } catch {
      if (!this.destruido && revision === this.revision) {
        this.pausar();
        this.fallar('ALMACEN_NO_DISPONIBLE');
      }
    }
  }

  /** Confirmación solo cuando el ciclo escribió datos; un pull en reposo no avisa. */
  private confirmarDescarga(resultado: ResultadoMotorSync): void {
    if (
      resultado.estado !== 'completo' ||
      !resultado.descarga ||
      resultado.descarga.aplicados === 0
    )
      return;
    this.descargaAplicadaInterna.update((n) => n + 1);
    const mensaje =
      resultado.descarga.tipo === 'bootstrap' ? 'Datos descargados.' : 'Datos actualizados.';
    this.avisos.mostrarMensaje(mensaje, { duracionMs: 3000 });
  }

  private activar(motivo: Motivo): void {
    if (!this.disponible()) {
      this.pausar();
      return;
    }
    if (!this.persistenciaSolicitada && this.modulo) {
      this.persistenciaSolicitada = true;
      void this.modulo
        .solicitarPersistencia(this.documento.defaultView?.navigator.storage)
        .catch(() => false)
        .then((valor) => {
          if (!this.destruido) this.persistenciaInterna.set(valor);
        });
    }
    if (!this.habilitado || motivo !== 'sesion') {
      const cola = this.colaInterna();
      const reanudaEnvios =
        motivo !== 'manual' &&
        (!this.habilitado || motivo === 'conexion') &&
        this.acceso.sesion()?.suscripcion.modo === 'escritura' &&
        ((cola?.pendientes ?? 0) > 0 || (cola?.enviando ?? 0) > 0);
      this.habilitado = true;
      this.errorInterno.set(null);
      const disparador: DisparadorSync = reanudaEnvios
        ? 'cambio'
        : motivo === 'sesion'
          ? 'apertura'
          : motivo;
      this.programador.reanudar(disparador);
    }
  }

  private async ejecutar(vigente: () => boolean): Promise<ResultadoMotorSync> {
    const actual = this.actual;
    if (!actual?.motor || !this.vigente(actual) || !vigente()) return { estado: 'cancelado' };
    actual.vigente = vigente;
    return actual.motor.sincronizar();
  }
  private fallar(code: 'COORDINACION_NO_DISPONIBLE' | 'ALMACEN_NO_DISPONIBLE'): void {
    this.errorInterno.set(
      new ApiError(
        503,
        code,
        code === 'COORDINACION_NO_DISPONIBLE'
          ? 'No se pudo coordinar la sincronización. Cierra las otras pestañas y vuelve a intentar.'
          : 'No se pudieron leer los cambios guardados. Vuelve a intentar antes de salir.',
      ),
    );
  }
}
