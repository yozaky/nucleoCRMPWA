import { firstValueFrom } from 'rxjs';
import {
  categoriaProductoSchema,
  impuestoSchema,
  unidadMedidaSchema,
  productoRespuestaSchema,
  productoCrearSchema,
  productoActualizarSchema,
  productoEliminarSchema,
  idSchema,
  type ProductoRespuesta,
} from 'shared';
import type { AccesoService } from '../core/acceso.service.js';
import type { ApiClient } from '../core/api-client.js';
import type { DatosSesion, AmbitoDatosSesion } from './datos-sesion.js';

export const ACCESO_CATALOGO = {
  permiso: 'inventario.mover',
  algunaCapacidad: ['crm', 'ventas', 'inventario'],
  escritura: true,
} as const;
/** Los comandos de catálogo requieren sesión comprobada y conexión; nunca usan outbox. */
export class EditorProductos {
  private readonly ambito: AmbitoDatosSesion;
  constructor(
    private readonly datos: DatosSesion,
    private readonly acceso: AccesoService,
    private readonly api: ApiClient,
    private readonly enLinea: () => boolean,
  ) {
    const ambito = datos.actual();
    if (!ambito) throw new Error('Vuelve a iniciar sesión.');
    this.ambito = ambito;
  }
  async comprobar() {
    const p = this.acceso.sesion()?.perfil;
    const c = this.ambito.contexto;
    if (!this.enLinea()) throw new Error('Conéctate a internet para guardar productos.');
    if (
      !p ||
      !this.datos.vigente(this.ambito) ||
      p.usuario.id !== c.usuario_id ||
      p.empresa.id !== c.empresa_id ||
      p.membresia.id !== c.membresia_id ||
      !this.acceso.permite(ACCESO_CATALOGO) ||
      !this.acceso.permite({ permiso: 'inventario.ver' })
    )
      throw new Error('El acceso al catálogo cambió. Vuelve a Productos.');
    await this.datos.base.comprobarContexto(c);
  }
  async cargar(id: string): Promise<ProductoRespuesta> {
    await this.comprobar();
    const p = await firstValueFrom(
      this.api.request('GET', `/productos/${idSchema.parse(id)}`, productoRespuestaSchema, {
        silenciosa: true,
      }),
    );
    await this.comprobar();
    if (p.id !== id || p.empresa_id !== this.ambito.contexto.empresa_id || p.eliminado_en)
      throw new Error('Este producto ya no está disponible.');
    return this.proyectar(p);
  }
  private proyectar(p: ProductoRespuesta): ProductoRespuesta {
    if (this.acceso.permite({ permiso: 'costos.ver' })) return p;
    const copia = { ...p };
    delete copia.costo;
    return copia;
  }
  async opciones() {
    await this.comprobar();
    const base = this.datos.base;
    const empresa = this.ambito.contexto.empresa_id;
    const filas = await base.transaction(
      'r',
      base.meta,
      base.entidad('unidad_medida'),
      base.entidad('impuesto'),
      base.entidad('categoria_producto'),
      async () => {
        await base.comprobarContexto(this.ambito.contexto);
        const leer = async (entidad: 'unidad_medida' | 'impuesto' | 'categoria_producto') =>
          (await base.entidad(entidad).where('empresa_id').equals(empresa).toArray())
            .filter((f) => !f.eliminado_en)
            .map((f) => f.datos);
        return {
          unidades: (await leer('unidad_medida')).map((f) => unidadMedidaSchema.parse(f)),
          impuestos: (await leer('impuesto')).map((f) => impuestoSchema.parse(f)),
          categorias: (await leer('categoria_producto')).map((f) =>
            categoriaProductoSchema.parse(f),
          ),
        };
      },
    );
    if (
      filas.impuestos.some((f) => f.empresa_id !== null && f.empresa_id !== empresa) ||
      filas.categorias.some((f) => f.empresa_id !== empresa)
    )
      throw new Error('No se pudo comprobar el catálogo.');
    await this.comprobar();
    return filas;
  }
  async guardar(entrada: unknown, anterior: ProductoRespuesta | null) {
    await this.comprobar();
    const datos = productoCrearSchema.parse(entrada);
    if (!this.acceso.permite({ permiso: 'costos.ver' })) delete datos.costo;
    if (anterior && anterior.empresa_id !== this.ambito.contexto.empresa_id)
      throw new Error('El producto pertenece a otra empresa.');
    const body = anterior
      ? productoActualizarSchema.parse({ ...datos, version: anterior.version })
      : datos;
    const p = await firstValueFrom(
      this.api.request(
        anterior ? 'PATCH' : 'POST',
        anterior ? `/productos/${idSchema.parse(anterior.id)}` : '/productos',
        productoRespuestaSchema,
        { body, silenciosa: true },
      ),
    );
    await this.comprobar();
    if (p.empresa_id !== this.ambito.contexto.empresa_id || (anterior && p.id !== anterior.id))
      throw new Error(
        'No se pudo comprobar el producto guardado. Revisa el catálogo antes de repetir.',
      );
    return this.proyectar(p);
  }
  async eliminar(producto: ProductoRespuesta): Promise<void> {
    await this.comprobar();
    if (producto.empresa_id !== this.ambito.contexto.empresa_id)
      throw new Error('El producto pertenece a otra empresa.');
    const eliminado = await firstValueFrom(
      this.api.request(
        'DELETE',
        `/productos/${idSchema.parse(producto.id)}`,
        productoRespuestaSchema,
        {
          body: productoEliminarSchema.parse({ version: producto.version }),
          silenciosa: true,
        },
      ),
    );
    await this.comprobar();
    if (
      eliminado.id !== producto.id ||
      eliminado.empresa_id !== producto.empresa_id ||
      !eliminado.eliminado_en
    )
      throw new Error('No se pudo comprobar la eliminación. Revisa el catálogo antes de repetir.');
  }
  async cargarImagen(producto: ProductoRespuesta, imagen: File) {
    await this.comprobar();
    if (producto.empresa_id !== this.ambito.contexto.empresa_id)
      throw new Error('El producto pertenece a otra empresa.');
    const body = new FormData();
    body.append('version', String(producto.version));
    body.append('imagen', imagen, 'producto.jpg');
    const p = await firstValueFrom(
      this.api.request(
        'POST',
        `/productos/${idSchema.parse(producto.id)}/imagen`,
        productoRespuestaSchema,
        { body, silenciosa: true },
      ),
    );
    await this.comprobar();
    if (p.id !== producto.id || p.empresa_id !== producto.empresa_id)
      throw new Error('No se pudo comprobar la imagen guardada.');
    return this.proyectar(p);
  }
}
