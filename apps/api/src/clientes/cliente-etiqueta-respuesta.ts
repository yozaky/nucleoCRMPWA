import { clienteEtiquetaSchema } from 'shared';
import type { ClienteEtiqueta, Prisma } from '../generated/prisma/client.js';

export const seleccionClienteEtiqueta = {
  id: true,
  empresa_id: true,
  creado_en: true,
  actualizado_en: true,
  eliminado_en: true,
  creado_por: true,
  actualizado_por: true,
  version: true,
  cliente_id: true,
  etiqueta_id: true,
} satisfies Prisma.ClienteEtiquetaSelect;
export function datosClienteEtiqueta(fila: ClienteEtiqueta) {
  return clienteEtiquetaSchema.parse({
    id: fila.id,
    empresa_id: fila.empresa_id,
    creado_por: fila.creado_por,
    actualizado_por: fila.actualizado_por,
    version: fila.version,
    creado_en: fila.creado_en.toISOString(),
    actualizado_en: fila.actualizado_en.toISOString(),
    eliminado_en: fila.eliminado_en?.toISOString() ?? null,
    cliente_id: fila.cliente_id,
    etiqueta_id: fila.etiqueta_id,
  });
}
