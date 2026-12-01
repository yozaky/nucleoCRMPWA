import { Dexie, liveQuery } from 'dexie';
import {
  almacenSchema,
  productoRespuestaSchema,
  existenciaSchema,
  unidadMedidaSchema,
  compararCantidades,
  ENTIDADES_SYNC,
} from 'shared';
import type { AccesoService } from '../core/acceso.service.js';
import type { DatosSesion, AmbitoDatosSesion } from './datos-sesion.js';
export interface AlmacenExistencias {
  readonly id: string;
  readonly nombre: string;
  readonly es_principal: boolean;
}
export interface ExistenciaLocal {
  readonly producto_id: string;
  readonly almacen_id: string;
  readonly producto_nombre: string;
  readonly imagen_archivo_id: string | null;
  readonly sku: string | null;
  readonly unidad: string;
  readonly cantidad: string | null;
  readonly stock_minimo: string | null;
  readonly bajo_minimo: boolean;
  readonly negativa: boolean;
  readonly pendiente: boolean;
}
export type OrdenExistencias = 'nombre-asc' | 'nombre-desc' | 'cantidad-asc' | 'cantidad-desc';
export interface ConsultaExistencias {
  readonly almacen_id: string | null;
  readonly busqueda: string;
  readonly orden: OrdenExistencias;
  readonly despues: ExistenciaLocal | null;
  readonly solo_alertas?: boolean;
  readonly producto_id?: string;
}
export interface PaginaExistencias {
  readonly listo: boolean;
  readonly actualizando: boolean;
  readonly incompleta: boolean;
  readonly almacenes: readonly AlmacenExistencias[];
  readonly almacen_id: string | null;
  readonly filas: readonly ExistenciaLocal[];
  readonly total: number;
  readonly siguiente: ExistenciaLocal | null;
}
const nombres = new Intl.Collator('es-MX', { sensitivity: 'base', numeric: true });
const normalizar = (t: string) =>
  t.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-MX');
/** Une copias descargadas. Una ausencia solo significa cero cuando terminó su descarga. */
export class ExistenciasLocales {
  private readonly ambito: AmbitoDatosSesion;
  constructor(
    private readonly datos: DatosSesion,
    private readonly acceso: AccesoService,
  ) {
    const a = datos.actual();
    if (!a) throw new Error('No hay acceso local vigente.');
    this.ambito = a;
  }
  private autorizar() {
    const perfil = this.acceso.sesion()?.perfil ?? this.acceso.local(),
      c = this.ambito.contexto;
    if (
      !this.datos.vigente(this.ambito) ||
      !perfil ||
      perfil.usuario.id !== c.usuario_id ||
      perfil.empresa.id !== c.empresa_id ||
      perfil.membresia.id !== c.membresia_id ||
      !this.acceso.permite({ permiso: 'inventario.ver', capacidad: 'inventario', consulta: true })
    )
      throw new Error('El acceso al inventario cambió.');
  }
  async listar(q: ConsultaExistencias): Promise<PaginaExistencias> {
    this.autorizar();
    const base = this.datos.base,
      empresa = this.ambito.contexto.empresa_id;
    return base.transaction(
      'r',
      [
        base.meta,
        base.remotos,
        base.entidad('producto'),
        base.entidad('almacen'),
        base.entidad('existencia'),
        base.entidad('unidad_medida'),
      ],
      async () => {
        await base.comprobarContexto(this.ambito.contexto);
        const cursor = (await base.meta.get('sync:cursor'))?.valor,
          entidades: unknown = JSON.parse((await base.meta.get('sync:entidades'))?.valor ?? 'null'),
          actualizando = !!(await base.meta.get('sync:descarga'))?.valor;
        const vacio: PaginaExistencias = {
          listo: false,
          actualizando,
          incompleta: true,
          almacenes: [],
          almacen_id: null,
          filas: [],
          total: 0,
          siguiente: null,
        };
        if (!cursor) {
          this.autorizar();
          return vacio;
        }
        if (
          !Array.isArray(entidades) ||
          !entidades.every(
            (e) => typeof e === 'string' && (ENTIDADES_SYNC as readonly string[]).includes(e),
          )
        )
          throw new Error('No se pudo comprobar la descarga del inventario.');
        if (
          !['producto', 'almacen', 'existencia', 'unidad_medida'].every((e) =>
            entidades.includes(e),
          )
        )
          throw new Error('La descarga no incluye inventario. Actualiza tu acceso.');
        const hayRetiradas = !!(await base.remotos
          .where('empresa_id')
          .equals(empresa)
          .filter((r) => r.entidad === 'existencia' && r.accion === 'delete')
          .count());
        const almacenes: AlmacenExistencias[] = [];
        for (const f of await base
          .entidad('almacen')
          .where('empresa_id')
          .equals(empresa)
          .toArray()) {
          if (f.eliminado_en) continue;
          const a = almacenSchema.parse(f.datos);
          if (a.id !== f.id || a.empresa_id !== empresa)
            throw new Error('No se pudo comprobar el almacén local.');
          if (a.activo && !a.eliminado_en)
            almacenes.push({ id: a.id, nombre: a.nombre, es_principal: a.es_principal });
        }
        almacenes.sort(
          (a, b) =>
            Number(b.es_principal) - Number(a.es_principal) ||
            nombres.compare(a.nombre, b.nombre) ||
            a.id.localeCompare(b.id),
        );
        const almacen = q.almacen_id ?? almacenes[0]?.id ?? null;
        if (almacen && !almacenes.some((a) => a.id === almacen))
          throw new Error('El almacén ya no está disponible. Actualiza la selección.');
        if (q.despues && q.despues.almacen_id !== almacen)
          throw new Error('El cursor pertenece a otro almacén. Vuelve a la primera página.');
        const cantidades = new Map<string, string | null>(),
          unidades = new Map<string, string>();
        for (const f of await base
          .entidad('unidad_medida')
          .where('empresa_id')
          .equals(empresa)
          .toArray()) {
          if (f.eliminado_en) continue;
          const u = unidadMedidaSchema.parse(f.datos);
          if (u.id !== f.id) throw new Error('No se pudo comprobar la unidad local.');
          unidades.set(u.id, u.abreviatura);
        }
        for (const f of await base
          .entidad('existencia')
          .where('empresa_id')
          .equals(empresa)
          .toArray()) {
          if (f.eliminado_en) continue;
          const e = existenciaSchema.parse(f.datos);
          if (e.id !== f.id || e.empresa_id !== empresa)
            throw new Error('No se pudo comprobar la existencia local.');
          if (e.eliminado_en || e.almacen_id !== almacen) continue;
          if (cantidades.has(e.producto_id))
            throw new Error('Hay dos copias de la misma existencia. Vuelve a sincronizar.');
          cantidades.set(
            e.producto_id,
            f.estado_sync === 'sincronizado' && f.version_servidor === e.version
              ? e.cantidad
              : null,
          );
        }
        const buscar = normalizar(q.busqueda.trim()).split(/\s+/u).filter(Boolean),
          filas: ExistenciaLocal[] = [];
        let total = 0,
          incompleta = false,
          errorLectura: unknown;
        const comparar = (a: ExistenciaLocal, b: ExistenciaLocal) => {
          let c: number;
          if (q.orden.startsWith('cantidad')) {
            if (a.cantidad === null && b.cantidad !== null) return 1;
            if (b.cantidad === null && a.cantidad !== null) return -1;
            c =
              a.cantidad === null || b.cantidad === null
                ? 0
                : compararCantidades(a.cantidad, b.cantidad);
          } else c = nombres.compare(a.producto_nombre, b.producto_nombre);
          return (q.orden.endsWith('desc') ? -c : c) || a.producto_id.localeCompare(b.producto_id);
        };
        if (almacen)
          await base
            .entidad('producto')
            .where('[empresa_id+id]')
            .between([empresa, Dexie.minKey], [empresa, Dexie.maxKey])
            .each((f) => {
              if (errorLectura !== undefined) return;
              try {
                if (f.eliminado_en) return;
                const p = productoRespuestaSchema.parse(f.datos);
                if (p.id !== f.id || p.empresa_id !== empresa)
                  throw new Error('No se pudo comprobar el producto local.');
                if (
                  p.eliminado_en ||
                  !p.activo ||
                  !p.controla_inventario ||
                  (q.producto_id !== undefined && p.id !== q.producto_id) ||
                  !buscar.every((t) =>
                    normalizar(`${p.nombre} ${p.sku ?? ''} ${p.codigo_barras ?? ''}`).includes(t),
                  )
                )
                  return;
                const cantidad = cantidades.has(p.id)
                  ? (cantidades.get(p.id) ?? null)
                  : actualizando || hayRetiradas || f.version_servidor === null
                    ? null
                    : '0.000';
                const fila: ExistenciaLocal = {
                  producto_id: p.id,
                  almacen_id: almacen,
                  producto_nombre: p.nombre,
                  imagen_archivo_id: p.imagen_archivo_id,
                  sku: p.sku,
                  unidad: unidades.get(p.unidad_id) ?? 'Unidad por actualizar',
                  cantidad,
                  stock_minimo: p.stock_minimo,
                  bajo_minimo:
                    cantidad !== null &&
                    p.stock_minimo !== null &&
                    compararCantidades(cantidad, p.stock_minimo) < 0,
                  negativa: cantidad !== null && compararCantidades(cantidad, '0') < 0,
                  pendiente: f.estado_sync === 'pendiente',
                };
                if (cantidad === null) incompleta = true;
                if (q.solo_alertas && !fila.bajo_minimo && !fila.negativa) return;
                total++;
                if (q.despues && comparar(fila, q.despues) <= 0) return;
                const posicion = filas.findIndex((x) => comparar(fila, x) < 0);
                filas.splice(posicion < 0 ? filas.length : posicion, 0, fila);
                if (filas.length > 51) filas.pop();
              } catch (error) {
                errorLectura = error;
              }
            });
        if (errorLectura !== undefined) throw errorLectura;
        this.autorizar();
        return {
          listo: true,
          actualizando,
          incompleta,
          almacenes,
          almacen_id: almacen,
          filas: filas.slice(0, 50),
          total,
          siguiente: filas.length > 50 ? (filas[49] ?? null) : null,
        };
      },
    );
  }
  observar(q: ConsultaExistencias, siguiente: (p: PaginaExistencias) => void, error: () => void) {
    const copia = structuredClone(q),
      s = liveQuery(() => this.listar(copia)).subscribe({ next: siguiente, error });
    return () => s.unsubscribe();
  }
}
