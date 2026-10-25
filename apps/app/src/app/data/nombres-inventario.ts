import { almacenSchema, productoRespuestaSchema } from 'shared';
import type { DatosSesion, AmbitoDatosSesion } from './datos-sesion.js';
/** Etiquetas locales, incluida la historia archivada; no devuelve costos ni otros campos. */
export function nombresInventario(
  datos: DatosSesion,
  ambito: AmbitoDatosSesion,
  producto: string | null,
  almacen: string | null,
) {
  return datos.base.transaction(
    'r',
    [datos.base.meta, datos.base.entidad('producto'), datos.base.entidad('almacen')],
    async () => {
      await datos.base.comprobarContexto(ambito.contexto);
      const nombre = async (entidad: 'producto' | 'almacen', id: string | null) => {
        const f = id
          ? await datos.base.entidad(entidad).get([ambito.contexto.empresa_id, id.toLowerCase()])
          : undefined;
        if (!f)
          return entidad === 'producto'
            ? 'Producto fuera de la copia local'
            : 'Almacén fuera de la copia local';
        const d =
          entidad === 'producto'
            ? productoRespuestaSchema.parse(f.datos)
            : almacenSchema.parse(f.datos);
        if (d.empresa_id !== ambito.contexto.empresa_id || d.id !== f.id)
          throw new Error('Copia local de otro negocio.');
        return d.nombre;
      };
      return [await nombre('producto', producto), await nombre('almacen', almacen)] as const;
    },
  );
}
