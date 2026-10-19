import { etiquetaSchema } from 'shared';
import type { Etiqueta, Prisma } from '../generated/prisma/client.js';

export const seleccionEtiquetaPublica = {
  id: true,
  empresa_id: true,
  creado_en: true,
  actualizado_en: true,
  eliminado_en: true,
  creado_por: true,
  actualizado_por: true,
  version: true,
  nombre: true,
  color: true,
} satisfies Prisma.EtiquetaSelect;
export type FilaEtiquetaPublica = Omit<Etiqueta, 'versiones_campos'>;

export function datosEtiqueta(fila: FilaEtiquetaPublica) {
  return etiquetaSchema.parse({
    id: fila.id,
    empresa_id: fila.empresa_id,
    creado_por: fila.creado_por,
    actualizado_por: fila.actualizado_por,
    version: fila.version,
    creado_en: fila.creado_en.toISOString(),
    actualizado_en: fila.actualizado_en.toISOString(),
    eliminado_en: fila.eliminado_en?.toISOString() ?? null,
    nombre: fila.nombre,
    color: fila.color,
  });
}
