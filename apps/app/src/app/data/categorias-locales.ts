import { liveQuery } from 'dexie';
import { categoriaProductoSchema, type CategoriaProducto } from 'shared';
import type { AccesoService } from '../core/acceso.service.js';
import type { DatosSesion, AmbitoDatosSesion } from './datos-sesion.js';
/** Solo resúmenes de la empresa comprobada, para lista paginada y selector buscable. */
export class CategoriasLocales {
  private readonly ambito: AmbitoDatosSesion;
  constructor(
    private readonly datos: DatosSesion,
    private readonly acceso: AccesoService,
  ) {
    const a = datos.actual();
    if (!a) throw new Error('Falta sesión local.');
    this.ambito = a;
  }
  private comprobar() {
    const p = this.acceso.sesion()?.perfil ?? this.acceso.local();
    const c = this.ambito.contexto;
    if (
      !p ||
      !this.datos.vigente(this.ambito) ||
      p.usuario.id !== c.usuario_id ||
      p.empresa.id !== c.empresa_id ||
      p.membresia.id !== c.membresia_id ||
      !this.acceso.permite({
        permiso: 'inventario.ver',
        algunaCapacidad: ['crm', 'ventas', 'inventario'],
        consulta: true,
      })
    )
      throw new Error('El acceso a las categorías cambió.');
  }
  async listar() {
    this.comprobar();
    const b = this.datos.base;
    const empresa = this.ambito.contexto.empresa_id;
    const filas = await b.transaction('r', b.meta, b.entidad('categoria_producto'), async () => {
      await b.comprobarContexto(this.ambito.contexto);
      return (await b.entidad('categoria_producto').where('empresa_id').equals(empresa).toArray())
        .filter((f) => !f.eliminado_en)
        .map((f) => {
          const c = categoriaProductoSchema.parse(f.datos);
          if (c.empresa_id !== empresa || c.id !== f.id)
            throw new Error('No se pudo comprobar la categoría.');
          return c;
        })
        .filter((c) => !c.eliminado_en)
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-MX') || a.id.localeCompare(b.id));
    });
    this.comprobar();
    return filas;
  }
  observar(siguiente: (filas: CategoriaProducto[]) => void, error: () => void) {
    const s = liveQuery(() => this.listar()).subscribe({ next: siguiente, error });
    return () => s.unsubscribe();
  }
}
