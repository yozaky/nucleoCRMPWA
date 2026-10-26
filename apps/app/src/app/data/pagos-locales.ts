import { Dexie, liveQuery } from 'dexie';
import {
  clienteSchema,
  clienteConsultaSchema,
  idSchema,
  pagoCopiaSyncSchema,
  pagoDetalleSchema,
  pagosConsultaSchema,
  pagoRegistrarEntradaSchema,
  compararImportes,
  syncBootstrapRespuestaSchema,
  type PagoDetalle,
  type PagoRespuesta,
  type PagosConsulta,
} from 'shared';
import type { AccesoService } from '../core/acceso.service.js';
import type { AmbitoDatosSesion, DatosSesion } from './datos-sesion.js';
import type { RegistroLectura } from './modelos-locales.js';
import { leerSesionGuardada } from './lectura-sesion.js';
import { ErrorEscrituraLocal } from './repositorio-local.js';

export interface PaginaPagosLocal {
  disponible: boolean;
  filas: PagoFilaLocal[];
  siguiente_cursor: string | null;
}
export type PagoFilaLocal = PagoRespuesta & { pendiente: boolean; revisar: boolean };
export type FichaPagoLocal = PagoDetalle & { pendiente: boolean; revisar: boolean };
const buscar = (v: string) => v.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-MX');

/** Consulta recibos oficiales y capturas locales autorizadas; las escrituras usan sus repositorios. */
export class PagosLocales {
  private readonly ambito: AmbitoDatosSesion;
  private readonly referencia:
    ReturnType<AccesoService['sesion']> | ReturnType<AccesoService['local']>;
  constructor(
    private readonly datos: DatosSesion,
    private readonly acceso: AccesoService,
  ) {
    const ambito = datos.actual();
    if (!ambito) throw new ErrorEscrituraLocal();
    this.ambito = ambito;
    this.referencia = acceso.sesion() ?? acceso.local();
  }
  private comprobar() {
    if (
      !this.referencia ||
      this.referencia !== (this.acceso.sesion() ?? this.acceso.local()) ||
      !this.datos.vigente(this.ambito) ||
      !this.acceso.permite({ permiso: 'cobranza.ver', capacidad: 'ventas', consulta: true }) ||
      !this.acceso.permite({ permiso: 'clientes.ver', consulta: true })
    )
      throw new ErrorEscrituraLocal();
  }
  private async perfil() {
    this.comprobar();
    const { base } = this.datos,
      c = this.ambito.contexto;
    await base.comprobarContexto(c);
    const s = leerSesionGuardada((await base.meta.get('sesion:lectura'))?.valor);
    const actual = this.acceso.sesion()?.perfil ?? this.acceso.local();
    const permisos = (p: NonNullable<typeof actual>['permisos']) =>
      p
        .map((v) => v.clave + ':' + v.alcance)
        .sort()
        .join('|');
    if (
      !s ||
      !actual ||
      s.epoca !== c.epoca ||
      s.huella !== (await base.meta.get('sync:acceso'))?.valor ||
      s.lectura.usuario.id !== c.usuario_id ||
      s.lectura.empresa.id !== c.empresa_id ||
      s.lectura.membresia.id !== c.membresia_id ||
      actual.usuario.id !== c.usuario_id ||
      actual.empresa.id !== c.empresa_id ||
      actual.membresia.id !== c.membresia_id ||
      actual.membresia.rol !== s.lectura.membresia.rol ||
      permisos(actual.permisos) !== permisos(s.lectura.permisos) ||
      !s.lectura.capacidades.includes('ventas') ||
      s.lectura.modo === 'exportacion' ||
      !['cobranza.ver', 'clientes.ver'].every((k) => s.lectura.permisos.some((p) => p.clave === k))
    )
      throw new ErrorEscrituraLocal();
    this.comprobar();
    return s.lectura;
  }
  private async ficha(fila: RegistroLectura<'pago'>): Promise<FichaPagoLocal | null> {
    const c = this.ambito.contexto,
      b = this.datos.base;
    if (fila.empresa_id !== c.empresa_id || fila.eliminado_en) return null;
    const operaciones = await b.outbox
      .where('[empresa_id+entidad+entidad_id]')
      .equals([c.empresa_id, 'pago', fila.id])
      .toArray();
    const r = pagoCopiaSyncSchema.safeParse(fila.datos);
    if (
      !r.success ||
      r.data.id !== fila.id ||
      r.data.empresa_id !== c.empresa_id ||
      (fila.version_servidor !== null && r.data.version !== fila.version_servidor) ||
      (await b.remotos.get([c.empresa_id, 'pago', fila.id]))?.accion === 'delete'
    )
      return null;
    if (fila.version_servidor === null) {
      const op = operaciones[0],
        e = pagoRegistrarEntradaSchema.safeParse(op?.datos['captura']);
      if (
        operaciones.length !== 1 ||
        op?.tipo !== 'pago.registrar' ||
        !e.success ||
        fila.estado_sync !== 'pendiente' ||
        r.data.folio_recibo !== 'Recibo local' ||
        r.data.creado_por !== c.membresia_id ||
        r.data.cliente_id !== e.data.cliente_id ||
        compararImportes(r.data.monto, e.data.monto) !== 0
      )
        return null;
    }
    const p = await this.perfil(),
      d = r.data;
    if (
      p.permisos.find((v) => v.clave === 'cobranza.ver')?.alcance === 'propios' &&
      d.creado_por !== c.membresia_id
    )
      return null;
    const padre = await b.entidad('cliente').get([c.empresa_id, d.cliente_id]);
    const completo = clienteSchema.safeParse(padre?.datos);
    const cliente = completo.success
      ? completo
      : p.membresia.rol === 'caja_almacen'
        ? clienteConsultaSchema.safeParse(padre?.datos)
        : completo;
    if (
      !padre ||
      padre.id !== d.cliente_id ||
      padre.empresa_id !== c.empresa_id ||
      padre.eliminado_en ||
      !cliente.success ||
      cliente.data.id !== d.cliente_id ||
      (completo.success &&
        (completo.data.empresa_id !== c.empresa_id ||
          completo.data.eliminado_en ||
          completo.data.bloqueado_en ||
          completo.data.anonimizado_en)) ||
      (await b.remotos.get([c.empresa_id, 'cliente', d.cliente_id]))?.accion === 'delete' ||
      (p.permisos.find((v) => v.clave === 'clientes.ver')?.alcance === 'propios' &&
        (!completo.success || completo.data.responsable_id !== c.membresia_id))
    )
      return null;
    const { aplicaciones, ...pago } = d;
    const detalle = pagoDetalleSchema.parse({
      pago: { ...pago, cliente_nombre: cliente.data.nombre },
      aplicaciones,
    });
    let revisar = operaciones.some((op) => op.estado === 'error');
    for (const ref of operaciones.flatMap((op) => op.referencias ?? []))
      revisar ||= (
        await b.outbox
          .where('[empresa_id+entidad+entidad_id]')
          .equals([c.empresa_id, ref.entidad, ref.id])
          .toArray()
      ).some((op) => op.estado === 'error');
    return {
      ...detalle,
      pendiente: operaciones.length > 0 || fila.version_servidor === null,
      revisar,
    };
  }
  async cargar(id: string): Promise<FichaPagoLocal | null> {
    idSchema.parse(id);
    this.comprobar();
    const b = this.datos.base;
    const d = await b.transaction('r', b.tables, async () => {
      await this.perfil();
      const fila = await b.entidad('pago').get([this.ambito.contexto.empresa_id, id]);
      const d = fila ? await this.ficha(fila) : null;
      await this.perfil();
      return d;
    });
    this.comprobar();
    return d;
  }
  async listar(consulta: Partial<PagosConsulta> = {}): Promise<PaginaPagosLocal> {
    const q = pagosConsultaSchema.parse({ ...consulta, limit: String(consulta.limit ?? 50) });
    this.comprobar();
    const b = this.datos.base,
      c = this.ambito.contexto;
    const pagina = await b.transaction('r', b.tables, async () => {
      await this.perfil();
      const filas: PagoFilaLocal[] = [];
      let desde = q.cursor ?? null;
      while (filas.length <= q.limit) {
        const lote = await b
          .entidad('pago')
          .where('[empresa_id+id]')
          .between(
            [c.empresa_id, desde ?? Dexie.minKey],
            [c.empresa_id, Dexie.maxKey],
            !desde,
            true,
          )
          .limit(51)
          .toArray();
        if (!lote.length) break;
        for (const fila of lote) {
          const d = await this.ficha(fila);
          if (!d) continue;
          const p = d.pago;
          if (
            (q.estado && (p.estado !== q.estado || d.pendiente)) ||
            (q.cliente_id && p.cliente_id !== q.cliente_id) ||
            (q.fecha_desde && p.fecha_pago < q.fecha_desde) ||
            (q.fecha_hasta && p.fecha_pago > q.fecha_hasta) ||
            (q.q &&
              !buscar(
                p.folio_recibo + ' ' + p.cliente_nombre + ' ' + (p.referencia ?? ''),
              ).includes(buscar(q.q)))
          )
            continue;
          filas.push({ ...p, pendiente: d.pendiente, revisar: d.revisar });
          if (filas.length > q.limit) break;
        }
        if (filas.length > q.limit || lote.length < 51) break;
        desde = lote.at(-1)?.id ?? null;
        if (!desde) break;
      }
      let disponible = filas.length > 0;
      try {
        disponible ||= syncBootstrapRespuestaSchema.shape.entidades
          .parse(JSON.parse((await b.meta.get('sync:entidades'))?.valor ?? '[]'))
          .includes('pago');
      } catch {
        disponible = false;
      }
      await this.perfil();
      const elegidas = filas.slice(0, q.limit);
      return {
        disponible,
        filas: elegidas,
        siguiente_cursor: filas.length > q.limit ? (elegidas.at(-1)?.id ?? null) : null,
      };
    });
    this.comprobar();
    return pagina;
  }
  observarLista(
    consulta: Partial<PagosConsulta>,
    siguiente: (pagina: PaginaPagosLocal) => void,
    error: (error: unknown) => void,
  ) {
    const q = { ...consulta };
    const s = liveQuery(async () => await this.listar(q)).subscribe({ next: siguiente, error });
    return () => s.unsubscribe();
  }
  observar(
    id: string,
    siguiente: (pago: FichaPagoLocal | null) => void,
    error: (error: unknown) => void,
  ) {
    const s = liveQuery(async () => await this.cargar(id)).subscribe({ next: siguiente, error });
    return () => s.unsubscribe();
  }
}
