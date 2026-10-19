import { clienteEtiquetaSchema, type CambioSync } from 'shared';
import type { RemotoLocal } from './modelos-locales.js';

/** Solo IDs y metadatos del vínculo; nunca conserva contenido eliminado de contactos o domicilios. */
export function copiaAsociacion(
  copia: CambioSync,
  conocida?: unknown,
): Pick<RemotoLocal, 'asociacion'> {
  if (copia.entidad !== 'cliente_etiqueta') return {};
  const resultado = clienteEtiquetaSchema.safeParse(
    copia.accion === 'upsert' ? copia.datos : conocida,
  );
  if (!resultado.success || resultado.data.id !== copia.id) return {};
  return { asociacion: resultado.data };
}
