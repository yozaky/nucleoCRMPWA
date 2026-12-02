import { BaseLocal, ErrorContextoLocal } from '../data/base-local.js';
import { ColaSync, type EnvioLocal } from '../data/cola-sync.js';
import { DescargasLocales } from '../data/descargas-locales.js';
import type { DescargaLocal } from '../data/descargas-locales.js';
import type { ContextoLocal } from '../data/modelos-locales.js';
import { ApiError } from './api-error.js';
import type { TransporteSync } from './transporte-sync.js';
import { leerSesionGuardada } from '../data/lectura-sesion.js';
import { ReferenciasCobroLocal } from '../data/referencias-cobro-local.js';

export type FaseSync = 'inactivo' | 'descargando' | 'enviando';
export interface ProgresoDescargaSync {
  readonly tipo: 'bootstrap' | 'pull';
  readonly paginas: number;
  /** Filas escritas de verdad; el traslape del servidor re-envía filas ya presentes. */
  readonly aplicados: number;
}
export interface DetalleCicloSync {
  readonly etapa: 'preparando' | 'enviando' | 'catalogos' | 'descargando' | 'completado';
  readonly enviosHechos: number;
  readonly totalEnviosInicial: number;
  readonly tipoDescarga: 'bootstrap' | 'pull' | null;
  readonly paginas: number;
  readonly totalPaquetes?: number | null;
  readonly recibidos: number;
  readonly aplicados: number;
  readonly entidadActual: string | null;
}
export interface ControlMotorSync {
  vigente(): boolean;
  enLinea(): boolean;
  permiteEscritura(): boolean;
  fase?(fase: FaseSync): void;
  progreso?(progreso: ProgresoDescargaSync): void;
  detalle?(detalle: DetalleCicloSync): void;
}
export interface DescargaCicloSync {
  readonly tipo: 'bootstrap' | 'pull';
  readonly aplicados: number;
}
export type ResultadoMotorSync =
  | { estado: 'completo'; continuar: boolean; descarga: DescargaCicloSync | null }
  | { estado: 'cancelado' | 'sin-conexion' | 'almacen' }
  | {
      estado: 'sesion' | 'actualizar' | 'limitado' | 'sin-permiso' | 'fallo';
      error: ApiError;
      reintentar_ms: number | null;
    };
class CicloCancelado extends Error {}
const ESPERAS_MS = [2000, 5000, 15_000, 60_000] as const;

/** Un ciclo finito. El servicio de integración añadirá disparadores, exclusión entre pestañas y timers. */
export class MotorSync {
  private readonly contexto: ContextoLocal;
  private readonly cola: ColaSync;
  private readonly descargas: DescargasLocales;
  private enCurso: Promise<ResultadoMotorSync> | null = null;
  private fallos = 0;
  constructor(
    private readonly base: BaseLocal,
    contexto: ContextoLocal,
    private readonly transporte: TransporteSync,
    private readonly control: ControlMotorSync,
  ) {
    this.contexto = Object.freeze({ ...contexto });
    this.cola = new ColaSync(base, contexto);
    this.descargas = new DescargasLocales(base, contexto);
  }

  sincronizar(): Promise<ResultadoMotorSync> {
    if (this.enCurso) return this.enCurso;
    const ciclo = this.ejecutar().finally(() => {
      this.control.fase?.('inactivo');
      this.enCurso = null;
    });
    this.enCurso = ciclo;
    return ciclo;
  }

  private async comprobar(): Promise<void> {
    if (!this.control.vigente()) throw new CicloCancelado();
    await this.base.transaction('r', this.base.meta, () =>
      this.base.comprobarContexto(this.contexto),
    );
    if (!this.control.vigente()) throw new CicloCancelado();
  }
  private async checkpoint(): Promise<string | null> {
    return this.base.transaction('r', this.base.meta, async () => {
      await this.base.comprobarContexto(this.contexto);
      return (await this.base.meta.get('sync:cursor'))?.valor ?? null;
    });
  }

  private detalleActual: DetalleCicloSync = {
    etapa: 'preparando',
    enviosHechos: 0,
    totalEnviosInicial: 0,
    tipoDescarga: null,
    paginas: 0,
    recibidos: 0,
    aplicados: 0,
    entidadActual: null,
  };

  private emitirDetalle(cambios: Partial<DetalleCicloSync>): void {
    this.detalleActual = { ...this.detalleActual, ...cambios };
    this.control.detalle?.(this.detalleActual);
  }

  private async ejecutar(): Promise<ResultadoMotorSync> {
    try {
      await this.comprobar();
      if (!this.control.enLinea()) return { estado: 'sin-conexion' };
      this.detalleActual = {
        etapa: 'preparando',
        enviosHechos: 0,
        totalEnviosInicial: 0,
        tipoDescarga: null,
        paginas: 0,
        recibidos: 0,
        aplicados: 0,
        entidadActual: null,
      };
      this.control.detalle?.(this.detalleActual);
      let continuar = false;
      if (this.control.permiteEscritura()) {
        this.control.fase?.('enviando');
        const totalEnviosInicial = await this.base.outbox
          .where('empresa_id')
          .equals(this.contexto.empresa_id)
          .filter((op) => op.estado !== 'error')
          .count();
        let enviosHechos = 0;
        this.emitirDetalle({ etapa: 'enviando', totalEnviosInicial, enviosHechos: 0 });
        // El push va primero: la escritura local no espera a la descarga y un
        // fallo de bootstrap/pull no deshace lo ya confirmado; el resultado
        // reintenta solo la descarga en el ciclo siguiente.
        for (let n = 0; n < 20; n++) {
          await this.comprobar();
          const envio = await this.cola.preparar();
          if (!envio) {
            continuar = false;
            break;
          }
          await this.enviar(envio);
          enviosHechos += envio.operaciones.length;
          this.emitirDetalle({
            etapa: 'enviando',
            enviosHechos: Math.min(totalEnviosInicial, enviosHechos),
          });
          continuar = n === 19;
        }
      }
      this.emitirDetalle({ etapa: 'catalogos' });
      await this.prepararMetodosPago();
      const tipos: Array<'bootstrap' | 'pull'> = [];
      let aplicados = 0;
      if (!(await this.checkpoint())) {
        tipos.push('bootstrap');
        aplicados += await this.descargar('bootstrap');
      }
      tipos.push('pull');
      aplicados += await this.descargar('pull');
      this.fallos = 0;
      this.emitirDetalle({ etapa: 'completado' });
      return {
        estado: 'completo',
        continuar,
        // El bootstrap manda: si hubo, el aviso habla de primera descarga.
        descarga: { tipo: tipos[0] ?? 'pull', aplicados },
      };
    } catch (error) {
      if (error instanceof CicloCancelado || error instanceof ErrorContextoLocal)
        return { estado: 'cancelado' };
      if (!(error instanceof ApiError)) return { estado: 'almacen' };
      if (error.status === 401) return { estado: 'sesion', error, reintentar_ms: null };
      if (error.status === 426) return { estado: 'actualizar', error, reintentar_ms: null };
      if (error.status === 403) return { estado: 'sin-permiso', error, reintentar_ms: null };
      if (error.status === 429) return { estado: 'limitado', error, reintentar_ms: 60_000 };
      const espera = ESPERAS_MS[Math.min(this.fallos++, ESPERAS_MS.length - 1)] ?? 60_000;
      return { estado: 'fallo', error, reintentar_ms: espera };
    }
  }

  private async enviar(envio: EnvioLocal): Promise<void> {
    try {
      const respuesta = await this.transporte.push(envio.operaciones);
      await this.comprobar();
      await this.cola.confirmar(envio, respuesta);
    } catch (error) {
      if (error instanceof CicloCancelado || error instanceof ErrorContextoLocal) throw error;
      await this.comprobar();
      const motivo =
        error instanceof ApiError && error.status === 401
          ? 'sesion'
          : error instanceof ApiError && error.status === 426
            ? 'version'
            : error instanceof ApiError && (error.status === 429 || error.status === 403)
              ? 'limite'
              : 'transitorio';
      await this.cola.interrumpir(envio, motivo);
      throw error;
    }
  }

  private async prepararMetodosPago(): Promise<void> {
    if (!this.transporte.metodosPago) return;
    const s = leerSesionGuardada((await this.base.meta.get('sesion:lectura'))?.valor)?.lectura;
    if (
      !s ||
      s.modo !== 'escritura' ||
      !s.capacidades.includes('ventas') ||
      !['cobranza.ver', 'cobranza.cobrar', 'ventas.ver', 'clientes.ver'].every((k) =>
        s.permisos.some((p) => p.clave === k),
      )
    )
      return;
    const catalogo = new ReferenciasCobroLocal(this.base, this.contexto);
    if ((await catalogo.metodos()).length) return;
    const huella = await catalogo.huella();
    let respuesta: unknown;
    try {
      respuesta = await this.transporte.metodosPago();
    } catch (e) {
      if (e instanceof ApiError && ![401, 426].includes(e.status)) return;
      throw e;
    }
    await this.comprobar();
    await catalogo.guardarMetodos(respuesta, huella);
  }

  /** Devuelve las filas escritas de verdad; el progreso alimenta la franja. */
  private async descargar(tipo: 'bootstrap' | 'pull'): Promise<number> {
    this.control.fase?.('descargando');
    let reiniciada = false;
    let descarga = await this.descargas.iniciar(tipo);
    let aplicados = 0;
    let previas = this.detalleActual.paginas;
    let recibidosPrevios = this.detalleActual.recibidos;
    let aplicadosPrevios = this.detalleActual.aplicados;
    const indicarAvance = (avance: DescargaLocal['avance'], entidadActual: string | null) => {
      this.control.progreso?.({
        tipo: descarga.tipo,
        paginas: avance.paginas,
        aplicados: avance.aplicados,
      });
      const validacionPosterior = tipo === 'bootstrap' ? 1 : 0;
      const estimado = avance.total ?? (previas > 0 ? avance.paginas + 1 : null);
      this.emitirDetalle({
        etapa: 'descargando',
        tipoDescarga: descarga.tipo,
        paginas: previas + avance.paginas,
        totalPaquetes: estimado === null ? null : previas + estimado + validacionPosterior,
        recibidos: recibidosPrevios + avance.recibidos,
        aplicados: aplicadosPrevios + avance.aplicados,
        entidadActual,
      });
    };
    indicarAvance(descarga.avance, null);
    for (;;) {
      await this.comprobar();
      try {
        if (descarga.tipo === 'pull' && descarga.cursor === null)
          throw new Error('La descarga incremental requiere un checkpoint.');
        let fraccion = 0;
        const recibirAvance = (valor: number) => {
          fraccion = valor;
        };
        const respuesta =
          descarga.tipo === 'bootstrap'
            ? await this.transporte.bootstrap(descarga.cursor, recibirAvance)
            : await this.transporte.pull(descarga.cursor as string, recibirAvance);
        await this.comprobar();
        const cambiosPagina =
          typeof respuesta === 'object' &&
          respuesta !== null &&
          'cambios' in respuesta &&
          Array.isArray((respuesta as { cambios: unknown }).cambios)
            ? (respuesta as { cambios: Array<{ entidad?: unknown }> }).cambios
            : [];
        const ultima = cambiosPagina.at(-1)?.entidad;
        const resultado = await this.descargas.aplicar(descarga, respuesta, fraccion);
        aplicados += resultado.aplicados;
        indicarAvance(resultado.avance, typeof ultima === 'string' ? ultima : null);
        if (!resultado.siguiente) return aplicados;
        descarga = resultado.siguiente;
      } catch (error) {
        // Solo un cursor rechazado por el servidor obliga a retirar las lecturas.
        // Ante un fallo temporal, el siguiente ciclo reintenta la página pendiente.
        if (
          !reiniciada &&
          descarga.cursor !== null &&
          error instanceof ApiError &&
          error.status === 409 &&
          error.code === 'ESTADO_INVALIDO'
        ) {
          await this.comprobar();
          await this.descargas.retirarLecturas();
          descarga = await this.descargas.iniciar('bootstrap');
          reiniciada = true;
          previas = 0;
          recibidosPrevios = 0;
          aplicadosPrevios = 0;
          aplicados = 0;
          indicarAvance(descarga.avance, null);
          continue;
        }
        throw error;
      }
    }
  }
}
