import { Dexie, liveQuery } from 'dexie';
import { compararImportes, productoRespuestaSchema } from 'shared';
import type { AccesoService } from '../core/acceso.service.js';
import type { DatosSesion, AmbitoDatosSesion } from './datos-sesion.js';

export interface ProductoLista {
  readonly id: string;
  readonly nombre: string;
  readonly sku: string | null;
  readonly codigo_barras: string | null;
  readonly imagen_archivo_id: string | null;
  readonly tipo: 'producto' | 'servicio';
  readonly activo: boolean;
  readonly precio: string;
  readonly incluye_iva: boolean;
  readonly costo?: string | null;
}
export type OrdenProductos = 'nombre-asc' | 'nombre-desc' | 'precio-asc' | 'precio-desc';
export interface ConsultaProductos {
  readonly busqueda: string;
  readonly activo: '' | 'activo' | 'inactivo';
  readonly tipo: '' | 'producto' | 'servicio';
  readonly orden: OrdenProductos;
  readonly despues: ProductoLista | null;
}
export interface PaginaProductos {
  readonly filas: readonly ProductoLista[];
  readonly total: number;
  readonly siguiente: ProductoLista | null;
}
const nombres = new Intl.Collator('es-MX', { sensitivity: 'base', numeric: true });
function normalizar(texto: string) {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-MX');
}

/** Consulta acotada de catálogo; nunca escribe productos ni los añade al outbox. */
export class ListaProductos {
  private readonly ambito: AmbitoDatosSesion;
  constructor(
    private readonly datos: DatosSesion,
    private readonly acceso: AccesoService,
  ) {
    const ambito = datos.actual();
    if (!ambito) throw new Error('No hay acceso local vigente.');
    this.ambito = ambito;
  }
  private autorizar() {
    const perfil = this.acceso.sesion()?.perfil ?? this.acceso.local();
    const c = this.ambito.contexto;
    if (
      !this.datos.vigente(this.ambito) ||
      !perfil ||
      perfil.usuario.id !== c.usuario_id ||
      perfil.empresa.id !== c.empresa_id ||
      perfil.membresia.id !== c.membresia_id ||
      !this.acceso.permite({
        permiso: 'inventario.ver',
        algunaCapacidad: ['crm', 'ventas', 'inventario'],
        consulta: true,
      })
    )
      throw new Error('El acceso a los productos cambió.');
    return this.acceso.permite({ permiso: 'costos.ver', consulta: true });
  }
  async listar(consulta: ConsultaProductos): Promise<PaginaProductos> {
    const costo = this.autorizar();
    const buscar = normalizar(consulta.busqueda.trim()).split(/\s+/u).filter(Boolean);
    const comparar = (a: ProductoLista, b: ProductoLista) => {
      const valor = consulta.orden.startsWith('precio')
        ? compararImportes(a.precio, b.precio)
        : nombres.compare(a.nombre, b.nombre);
      return (consulta.orden.endsWith('desc') ? -valor : valor) || a.id.localeCompare(b.id);
    };
    return this.datos.base.transaction(
      'r',
      this.datos.base.meta,
      this.datos.base.entidad('producto'),
      async () => {
        await this.datos.base.comprobarContexto(this.ambito.contexto);
        const filas: ProductoLista[] = [];
        let errorLectura: unknown;
        let total = 0;
        const empresa = this.ambito.contexto.empresa_id;
        await this.datos.base
          .entidad('producto')
          .where('[empresa_id+id]')
          .between([empresa, Dexie.minKey], [empresa, Dexie.maxKey])
          .each((fila) => {
            if (errorLectura !== undefined) return;
            try {
              if (fila.eliminado_en) return;
              const p = productoRespuestaSchema.parse(fila.datos);
              if (p.id !== fila.id || p.empresa_id !== empresa)
                throw new Error('No se pudo comprobar el producto local.');
              if (
                p.eliminado_en ||
                (consulta.tipo && p.tipo !== consulta.tipo) ||
                (consulta.activo && p.activo !== (consulta.activo === 'activo'))
              )
                return;
              const texto = normalizar(`${p.nombre} ${p.sku ?? ''} ${p.codigo_barras ?? ''}`);
              if (!buscar.every((parte) => texto.includes(parte))) return;
              total++;
              const resumen: ProductoLista = {
                id: p.id,
                nombre: p.nombre,
                sku: p.sku,
                codigo_barras: p.codigo_barras,
                imagen_archivo_id: p.imagen_archivo_id,
                tipo: p.tipo,
                activo: p.activo,
                precio: p.precio_venta,
                incluye_iva: p.precio_incluye_iva,
                ...(costo && p.costo !== undefined ? { costo: p.costo } : {}),
              };
              if (consulta.despues && comparar(resumen, consulta.despues) <= 0) return;
              const posicion = filas.findIndex((otra) => comparar(resumen, otra) < 0);
              filas.splice(posicion < 0 ? filas.length : posicion, 0, resumen);
              if (filas.length > 51) filas.pop();
            } catch (error) {
              // Propagar fuera del callback evita que el cursor oculte una copia inválida.
              errorLectura = error;
            }
          });
        if (errorLectura !== undefined) throw errorLectura;
        if (this.autorizar() !== costo) throw new Error('El acceso a los costos cambió.');
        return {
          filas: filas.slice(0, 50),
          total,
          siguiente: filas.length > 50 ? (filas[49] ?? null) : null,
        };
      },
    );
  }
  observar(
    consulta: ConsultaProductos,
    siguiente: (p: PaginaProductos) => void,
    error: () => void,
  ) {
    const copia = structuredClone(consulta);
    const sub = liveQuery(() => this.listar(copia)).subscribe({ next: siguiente, error });
    return () => sub.unsubscribe();
  }
}
