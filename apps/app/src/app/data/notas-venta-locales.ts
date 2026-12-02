import { Dexie, liveQuery } from 'dexie';
import {
  notasVentaConsultaSchema,
  notaVentaCopiaSyncSchema,
  notaVentaDetalleSchema,
  notaVentaRespuestaSchema,
  idSchema,
  syncBootstrapRespuestaSchema,
  authMeRespuestaSchema,
  type NotaVentaCopiaSync,
  type NotaVentaDetalle,
  type NotaVentaResumen,
  type NotasVentaConsulta,
} from 'shared';
import { notaVentaPdfEntradaSchema, type NotaVentaPdfEntrada } from 'shared/pdf';
import type { AccesoService } from '../core/acceso.service.js';
import type { DatosSesion, AmbitoDatosSesion } from './datos-sesion.js';
import type { RegistroLectura } from './modelos-locales.js';
import { AccesoNotasVentaLocal } from './acceso-notas-venta-local.js';
import { ErrorEscrituraLocal } from './repositorio-local.js';

export interface FichaNotaVentaLocal {
  detalle: NotaVentaDetalle;
  revision_local: number;
  pendiente: boolean;
  revisar: boolean;
  folio_local: boolean;
  emision_pendiente: boolean;
}
export interface PaginaNotasVentaLocal {
  disponible: boolean;
  filas: NotaVentaResumen[];
  siguiente_cursor: string | null;
  pendientes: string[];
  revisar: string[];
}
export function detalleNotaDesdeCopia(copia: NotaVentaCopiaSync): NotaVentaDetalle {
  const cabecera = Object.fromEntries(
    Object.keys(notaVentaRespuestaSchema.shape).map((campo) => [
      campo,
      copia[campo as keyof NotaVentaCopiaSync],
    ]),
  );
  return notaVentaDetalleSchema.parse({
    nota_venta: cabecera,
    cliente_nombre: copia.cliente_nombre,
    partidas: copia.partidas,
  });
}
function buscar(texto: string) {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-MX');
}

/** Las pantallas leen exclusivamente esta vista local; no contiene transporte HTTP. */
export class NotasVentaLocales {
  private readonly ambito: AmbitoDatosSesion;
  private readonly referencia:
    ReturnType<AccesoService['sesion']> | ReturnType<AccesoService['local']>;
  constructor(
    private readonly datos: DatosSesion,
    private readonly acceso: AccesoService,
  ) {
    const ambito = datos.actual();
    if (!ambito)
      throw new Error('Los datos locales todavía no están disponibles. Vuelve a sincronizar.');
    this.ambito = ambito;
    this.referencia = acceso.sesion() ?? acceso.local();
  }
  private comprobarVista() {
    if (
      !this.referencia ||
      this.referencia !== (this.acceso.sesion() ?? this.acceso.local()) ||
      !this.datos.vigente(this.ambito) ||
      !this.acceso.permite({ permiso: 'ventas.ver', capacidad: 'ventas', consulta: true }) ||
      !this.acceso.permite({ permiso: 'clientes.ver', consulta: true })
    )
      throw new ErrorEscrituraLocal();
  }
  private async perfil() {
    this.comprobarVista();
    const perfil = await new AccesoNotasVentaLocal(this.datos.base, this.ambito.contexto).autorizar(
      false,
    );
    const actual = this.acceso.sesion()?.perfil ?? this.acceso.local();
    const firma = (permisos: typeof perfil.permisos) =>
      permisos
        .map((p) => p.clave + ':' + p.alcance)
        .sort()
        .join('|');
    if (
      !actual ||
      actual.usuario.id !== this.ambito.contexto.usuario_id ||
      actual.empresa.id !== this.ambito.contexto.empresa_id ||
      actual.membresia.id !== this.ambito.contexto.membresia_id ||
      actual.membresia.rol !== perfil.membresia.rol ||
      firma(actual.permisos) !== firma(perfil.permisos)
    )
      throw new ErrorEscrituraLocal();
    this.comprobarVista();
    return perfil;
  }
  private async ficha(fila: RegistroLectura<'nota_venta'>): Promise<FichaNotaVentaLocal | null> {
    const contexto = this.ambito.contexto;
    if (fila.eliminado_en || fila.empresa_id !== contexto.empresa_id) return null;
    const validacion = notaVentaCopiaSyncSchema.safeParse(fila.datos);
    if (!validacion.success) return null;
    const copia = validacion.data;
    if (copia.id !== fila.id || copia.empresa_id !== contexto.empresa_id) return null;
    if (
      (await this.datos.base.remotos.get([contexto.empresa_id, 'nota_venta', fila.id]))?.accion ===
      'delete'
    )
      return null;
    const perfil = await this.perfil();
    if (
      perfil.permisos.find((p) => p.clave === 'ventas.ver')?.alcance === 'propios' &&
      copia.vendedor_id !== contexto.membresia_id
    )
      return null;
    try {
      const { cliente } = await new AccesoNotasVentaLocal(this.datos.base, contexto).cliente(
        copia.cliente_id,
        false,
      );
      const operaciones = await this.datos.base.outbox
        .where('[empresa_id+entidad+entidad_id]')
        .equals([contexto.empresa_id, 'nota_venta', fila.id])
        .toArray();
      return {
        detalle: detalleNotaDesdeCopia({ ...copia, cliente_nombre: cliente.nombre }),
        revision_local: fila.revision_local,
        pendiente: operaciones.length > 0 || fila.estado_sync === 'pendiente',
        emision_pendiente: operaciones.some((op) => op.tipo === 'nota_venta.emitir'),
        revisar:
          operaciones.some((op) => op.estado === 'error') ||
          (operaciones.length > 0 && copia.estado !== 'borrador'),
        folio_local: fila.version_servidor === null,
      };
    } catch (error) {
      if (error instanceof ErrorEscrituraLocal) return null;
      throw error;
    }
  }
  async cargar(id: string): Promise<FichaNotaVentaLocal | null> {
    idSchema.parse(id);
    this.comprobarVista();
    const base = this.datos.base;
    const ficha = await base.transaction('r', base.tables, async () => {
      await this.perfil();
      const fila = await base.entidad('nota_venta').get([this.ambito.contexto.empresa_id, id]);
      const resultado = fila ? await this.ficha(fila) : null;
      await this.perfil();
      return resultado;
    });
    this.comprobarVista();
    return ficha;
  }
  async empresaPdf(): Promise<string> {
    this.comprobarVista();
    const base = this.datos.base;
    const nombre = await base.transaction('r', base.tables, async () => {
      const perfil = await this.perfil();
      if (!perfil.capacidades.includes('cotizacion_pdf')) throw new ErrorEscrituraLocal();
      const e = authMeRespuestaSchema.shape.empresa
        .pick({ id: true, nombre_comercial: true })
        .parse(JSON.parse((await base.meta.get('empresa:pdf'))?.valor ?? 'null'));
      if (e.id !== this.ambito.contexto.empresa_id) throw new ErrorEscrituraLocal();
      return e.nombre_comercial;
    });
    this.comprobarVista();
    return nombre;
  }
  async documentoPdf(id: string): Promise<NotaVentaPdfEntrada> {
    return this.datos.base.transaction('r', this.datos.base.tables, async () => {
      const ficha = await this.cargar(id);
      if (!ficha || ficha.revisar) throw new ErrorEscrituraLocal();
      const d = ficha.detalle,
        n = d.nota_venta;
      return notaVentaPdfEntradaSchema.parse({
        empresa: { nombre: await this.empresaPdf() },
        cliente: { nombre: d.cliente_nombre },
        nota_venta: {
          folio: n.folio,
          moneda: n.moneda,
          estado: n.estado,
          condicion_pago: n.condicion_pago,
          fecha_emision: n.fecha_emision,
          fecha_vencimiento: n.fecha_vencimiento,
          subtotal: n.subtotal,
          impuestos_total: n.impuestos_total,
          descuento_total: n.descuento_total,
          total: n.total,
          total_pagado: n.total_pagado,
          saldo: n.saldo,
          estatus_cobro: n.estatus_cobro,
        },
        partidas: d.partidas.map((p) => ({
          descripcion: p.descripcion,
          unidad: p.unidad,
          cantidad: p.cantidad,
          precio_unitario: p.precio_unitario,
          precio_incluye_iva: p.precio_incluye_iva,
          descuento_pct: p.descuento_pct,
          tasa_impuesto: p.tasa_impuesto,
          exento: p.exento,
          importe: p.importe,
          impuesto_monto: p.impuesto_monto,
          total_partida: p.total_partida,
        })),
      });
    });
  }
  async listar(consulta: Partial<NotasVentaConsulta> = {}): Promise<PaginaNotasVentaLocal> {
    const q = notasVentaConsultaSchema.parse({
      ...consulta,
      ...(consulta.limit === undefined ? {} : { limit: String(consulta.limit) }),
    });
    this.comprobarVista();
    const base = this.datos.base;
    const pagina = await base.transaction('r', base.tables, async () => {
      await this.perfil();
      const fichas: FichaNotaVentaLocal[] = [];
      let desde = q.cursor ?? null;
      while (fichas.length <= q.limit) {
        const filas = await base
          .entidad('nota_venta')
          .where('[empresa_id+id]')
          .between(
            [this.ambito.contexto.empresa_id, desde ?? Dexie.minKey],
            [this.ambito.contexto.empresa_id, Dexie.maxKey],
            !desde,
            true,
          )
          .limit(51)
          .toArray();
        if (!filas.length) break;
        for (const fila of filas) {
          const f = await this.ficha(fila);
          if (!f) continue;
          const c = f.detalle.nota_venta;
          if (
            (q.estado && c.estado !== q.estado) ||
            (q.estatus_cobro && c.estatus_cobro !== q.estatus_cobro) ||
            (q.cliente_id && c.cliente_id !== q.cliente_id) ||
            (q.q && !buscar(c.folio + ' ' + f.detalle.cliente_nombre).includes(buscar(q.q)))
          )
            continue;
          fichas.push(f);
          if (fichas.length > q.limit) break;
        }
        if (fichas.length > q.limit || filas.length < 51) break;
        desde = filas.at(-1)?.id ?? null;
        if (!desde) break;
      }
      let disponible = fichas.length > 0;
      try {
        disponible ||= syncBootstrapRespuestaSchema.shape.entidades
          .parse(JSON.parse((await base.meta.get('sync:entidades'))?.valor ?? '[]'))
          .includes('nota_venta');
      } catch {
        disponible = false;
      }
      const elegidas = fichas.slice(0, q.limit);
      await this.perfil();
      return {
        disponible,
        filas: elegidas.map((f) => ({
          ...f.detalle.nota_venta,
          cliente_nombre: f.detalle.cliente_nombre,
        })),
        siguiente_cursor:
          fichas.length > q.limit ? (elegidas.at(-1)?.detalle.nota_venta.id ?? null) : null,
        pendientes: elegidas.filter((f) => f.pendiente).map((f) => f.detalle.nota_venta.id),
        revisar: elegidas.filter((f) => f.revisar).map((f) => f.detalle.nota_venta.id),
      };
    });
    this.comprobarVista();
    return pagina;
  }
  observarLista(
    consulta: Partial<NotasVentaConsulta>,
    siguiente: (pagina: PaginaNotasVentaLocal) => void,
    error: (error: unknown) => void,
  ) {
    const parametros = { ...consulta };
    // Dexie necesita reconocer el ámbito async para conservar su zona en las lecturas anidadas.
    const sub = liveQuery(async () => await this.listar(parametros)).subscribe({
      next: siguiente,
      error,
    });
    return () => sub.unsubscribe();
  }
  observar(
    id: string,
    siguiente: (ficha: FichaNotaVentaLocal | null) => void,
    error: (error: unknown) => void,
  ) {
    let ultimo: string | undefined;
    const sub = liveQuery(async () => await this.cargar(id)).subscribe({
      next: (ficha) => {
        const huella = ficha
          ? `${ficha.detalle.nota_venta.id}:${ficha.detalle.nota_venta.version}:${ficha.revision_local}:${ficha.pendiente}:${ficha.revisar}:${ficha.folio_local}:${ficha.emision_pendiente}:${JSON.stringify(ficha.detalle)}`
          : 'null';
        if (huella === ultimo) return;
        ultimo = huella;
        siguiente(ficha);
      },
      error,
    });
    return () => sub.unsubscribe();
  }
}
