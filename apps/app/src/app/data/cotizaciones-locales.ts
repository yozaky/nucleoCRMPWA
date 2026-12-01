import { Dexie, liveQuery } from 'dexie';
import {
  cotizacionesConsultaSchema,
  cotizacionCopiaSyncSchema,
  cotizacionDetalleSchema,
  cotizacionSchema,
  idSchema,
  syncBootstrapRespuestaSchema,
  authMeRespuestaSchema,
  cotizacionCrearEntradaSchema,
  productoRespuestaSchema,
  type CotizacionCopiaSync,
  type CotizacionDetalle,
  type CotizacionResumen,
  type CotizacionesConsulta,
} from 'shared';
import type { AccesoService } from '../core/acceso.service.js';
import type { DatosSesion, AmbitoDatosSesion } from './datos-sesion.js';
import type { RegistroLectura } from './modelos-locales.js';
import { AccesoCotizacionesLocal } from './acceso-cotizaciones-local.js';
import { ErrorEscrituraLocal } from './repositorio-local.js';

export interface FichaCotizacionLocal {
  detalle: CotizacionDetalle;
  revision_local: number;
  pendiente: boolean;
  revisar: boolean;
  folio_local: boolean;
}
export interface PaginaCotizacionesLocal {
  disponible: boolean;
  filas: CotizacionResumen[];
  siguiente_cursor: string | null;
  pendientes: string[];
  revisar: string[];
}
export interface ProductosCotizadosLocal {
  cotizacion_id: string;
  folio: string | null;
  total_partidas: number;
  partidas: {
    id: string;
    producto_id: string | null;
    descripcion: string;
    imagen_archivo_id: string | null;
  }[];
}
export function detalleDesdeCopia(copia: CotizacionCopiaSync): CotizacionDetalle {
  const cabecera = Object.fromEntries(
    Object.keys(cotizacionSchema.shape).map((campo) => [
      campo,
      copia[campo as keyof CotizacionCopiaSync],
    ]),
  );
  return cotizacionDetalleSchema.parse({
    cotizacion: cabecera,
    cliente_nombre: copia.cliente_nombre,
    partidas: copia.partidas,
    nota_venta_id: copia.nota_venta_id,
  });
}
function buscar(texto: string) {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-MX');
}

/** Las pantallas leen exclusivamente esta vista local; no contiene transporte HTTP. */
export class CotizacionesLocales {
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
    const perfil = await new AccesoCotizacionesLocal(
      this.datos.base,
      this.ambito.contexto,
    ).autorizar(false);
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
  private async ficha(fila: RegistroLectura<'cotizacion'>): Promise<FichaCotizacionLocal | null> {
    const contexto = this.ambito.contexto;
    if (fila.eliminado_en || fila.empresa_id !== contexto.empresa_id) return null;
    const validacion = cotizacionCopiaSyncSchema.safeParse(fila.datos);
    if (!validacion.success) return null;
    const copia = validacion.data;
    if (copia.id !== fila.id || copia.empresa_id !== contexto.empresa_id) return null;
    if (
      (await this.datos.base.remotos.get([contexto.empresa_id, 'cotizacion', fila.id]))?.accion ===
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
      const { cliente } = await new AccesoCotizacionesLocal(this.datos.base, contexto).cliente(
        copia.cliente_id,
        false,
      );
      const operaciones = await this.datos.base.outbox
        .where('[empresa_id+entidad+entidad_id]')
        .equals([contexto.empresa_id, 'cotizacion', fila.id])
        .toArray();
      return {
        detalle: detalleDesdeCopia({ ...copia, cliente_nombre: cliente.nombre }),
        revision_local: fila.revision_local,
        pendiente: operaciones.length > 0 || fila.estado_sync === 'pendiente',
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
  async cargar(id: string): Promise<FichaCotizacionLocal | null> {
    idSchema.parse(id);
    this.comprobarVista();
    const base = this.datos.base;
    const ficha = await base.transaction('r', base.tables, async () => {
      await this.perfil();
      const fila = await base.entidad('cotizacion').get([this.ambito.contexto.empresa_id, id]);
      const resultado = fila ? await this.ficha(fila) : null;
      await this.perfil();
      return resultado;
    });
    this.comprobarVista();
    return ficha;
  }
  observarProductosPorOportunidad(
    oportunidades: readonly { id: string; cliente_id: string }[],
    siguiente: (resultado: ReadonlyMap<string, ProductosCotizadosLocal>) => void,
    error: () => void,
  ) {
    const clientes = new Map(oportunidades.map((o) => [o.id, o.cliente_id]));
    const base = this.datos.base;
    const empresa = this.ambito.contexto.empresa_id;
    const suscripcion = liveQuery(async () => {
      this.comprobarVista();
      const resultado = await base.transaction('r', base.tables, async () => {
        await this.perfil();
        const verFotos = this.acceso.permite({ permiso: 'inventario.ver', consulta: true });
        const filas = await base
          .entidad('cotizacion')
          .where('empresa_id')
          .equals(empresa)
          .filter(
            (f) =>
              !f.eliminado_en &&
              !!f.datos.oportunidad_id &&
              clientes.get(f.datos.oportunidad_id) === f.datos.cliente_id,
          )
          .toArray();
        filas.sort(
          (a, b) =>
            b.datos.fecha_emision.localeCompare(a.datos.fecha_emision) || b.id.localeCompare(a.id),
        );
        const porOportunidad = new Map<string, ProductosCotizadosLocal>();
        for (const fila of filas) {
          const oportunidad = fila.datos.oportunidad_id!;
          if (porOportunidad.has(oportunidad)) continue;
          const ficha = await this.ficha(fila);
          if (!ficha) continue;
          const { cotizacion, partidas } = ficha.detalle;
          const visibles = await Promise.all(
            partidas.slice(0, 3).map(async (p) => {
              const producto =
                verFotos && p.producto_id
                  ? await base.entidad('producto').get([empresa, p.producto_id])
                  : null;
              const datos = productoRespuestaSchema.safeParse(producto?.datos);
              const imagen =
                datos.success &&
                datos.data.id === p.producto_id &&
                datos.data.empresa_id === empresa &&
                !producto?.eliminado_en &&
                !datos.data.eliminado_en &&
                (await base.remotos.get([empresa, 'producto', datos.data.id]))?.accion !== 'delete'
                  ? datos.data.imagen_archivo_id
                  : null;
              return {
                id: p.id,
                producto_id: p.producto_id,
                descripcion: p.descripcion,
                imagen_archivo_id: imagen,
              };
            }),
          );
          porOportunidad.set(oportunidad, {
            cotizacion_id: cotizacion.id,
            folio: cotizacion.folio,
            total_partidas: partidas.length,
            partidas: visibles,
          });
        }
        await this.perfil();
        return porOportunidad;
      });
      this.comprobarVista();
      return resultado;
    }).subscribe({ next: siguiente, error });
    return () => suscripcion.unsubscribe();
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
  async capturaPdf(id: string) {
    const base = this.datos.base;
    return base.transaction('r', base.tables, async () => {
      const f = await this.cargar(id);
      if (!f || f.detalle.cotizacion.estado !== 'borrador') throw new ErrorEscrituraLocal();
      const d = f.detalle,
        c = d.cotizacion;
      const captura = cotizacionCrearEntradaSchema.parse({
        cliente_id: c.cliente_id,
        fecha_emision: c.fecha_emision,
        vigencia_hasta: c.vigencia_hasta,
        condiciones: c.condiciones,
        partidas: d.partidas.map((p) => ({
          orden: p.orden,
          producto_id: p.producto_id,
          descripcion: p.descripcion,
          unidad: p.unidad,
          cantidad: p.cantidad,
          precio_unitario: p.precio_unitario,
          precio_incluye_iva: p.precio_incluye_iva,
          descuento_pct: p.descuento_pct,
          impuesto_id: p.impuesto_id,
          tasa_impuesto: p.tasa_impuesto,
          exento: p.exento,
        })),
      });
      return {
        captura,
        empresa: { nombre: await this.empresaPdf() },
        cliente: { id: c.cliente_id, nombre: d.cliente_nombre },
        persistida: true,
      };
    });
  }
  async listar(consulta: Partial<CotizacionesConsulta> = {}): Promise<PaginaCotizacionesLocal> {
    const q = cotizacionesConsultaSchema.parse({
      ...consulta,
      ...(consulta.limit === undefined ? {} : { limit: String(consulta.limit) }),
    });
    this.comprobarVista();
    const base = this.datos.base;
    const pagina = await base.transaction('r', base.tables, async () => {
      await this.perfil();
      const fichas: FichaCotizacionLocal[] = [];
      let desde = q.cursor ?? null;
      while (fichas.length <= q.limit) {
        const filas = await base
          .entidad('cotizacion')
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
          const c = f.detalle.cotizacion;
          if (
            (q.estado && c.estado !== q.estado) ||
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
          .includes('cotizacion');
      } catch {
        disponible = false;
      }
      const elegidas = fichas.slice(0, q.limit);
      await this.perfil();
      return {
        disponible,
        filas: elegidas.map((f) => ({
          ...f.detalle.cotizacion,
          cliente_nombre: f.detalle.cliente_nombre,
        })),
        siguiente_cursor:
          fichas.length > q.limit ? (elegidas.at(-1)?.detalle.cotizacion.id ?? null) : null,
        pendientes: elegidas.filter((f) => f.pendiente).map((f) => f.detalle.cotizacion.id),
        revisar: elegidas.filter((f) => f.revisar).map((f) => f.detalle.cotizacion.id),
      };
    });
    this.comprobarVista();
    return pagina;
  }
  observarLista(
    consulta: Partial<CotizacionesConsulta>,
    siguiente: (pagina: PaginaCotizacionesLocal) => void,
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
    siguiente: (ficha: FichaCotizacionLocal | null) => void,
    error: (error: unknown) => void,
  ) {
    let ultimo: string | undefined;
    const sub = liveQuery(async () => await this.cargar(id)).subscribe({
      next: (ficha) => {
        const huella = ficha
          ? `${ficha.detalle.cotizacion.id}:${ficha.detalle.cotizacion.version}:${ficha.revision_local}:${ficha.pendiente}:${ficha.revisar}:${ficha.folio_local}:${JSON.stringify(ficha.detalle)}`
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
