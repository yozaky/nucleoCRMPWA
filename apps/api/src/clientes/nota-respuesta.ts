import { notaRespuestaSchema } from 'shared';
import type { Nota } from '../generated/prisma/client.js';

export type FilaNotaPublica = Omit<Nota, 'versiones_campos'>;

export function datosNota(fila: FilaNotaPublica) {
  return notaRespuestaSchema.parse({
    id: fila.id,
    empresa_id: fila.empresa_id,
    creado_en: fila.creado_en.toISOString(),
    actualizado_en: fila.actualizado_en.toISOString(),
    eliminado_en: fila.eliminado_en?.toISOString() ?? null,
    creado_por: fila.creado_por,
    actualizado_por: fila.actualizado_por,
    version: fila.version,
    cliente_id: fila.cliente_id,
    oportunidad_id: fila.oportunidad_id,
    autor_id: fila.autor_id,
    contenido: fila.contenido,
    fijada: fila.fijada,
  });
}
