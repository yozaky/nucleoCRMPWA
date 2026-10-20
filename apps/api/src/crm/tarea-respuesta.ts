import { tareaSchema } from 'shared';
import type { Tarea } from '../generated/prisma/client.js';
export function datosTarea(f: Omit<Tarea, 'versiones_campos'>) {
  return tareaSchema.parse({
    id: f.id,
    empresa_id: f.empresa_id,
    creado_en: f.creado_en.toISOString(),
    actualizado_en: f.actualizado_en.toISOString(),
    eliminado_en: f.eliminado_en?.toISOString() ?? null,
    creado_por: f.creado_por,
    actualizado_por: f.actualizado_por,
    version: f.version,
    asignada_a: f.asignada_a,
    cliente_id: f.cliente_id,
    oportunidad_id: f.oportunidad_id,
    titulo: f.titulo,
    descripcion: f.descripcion,
    vence_en: f.vence_en?.toISOString() ?? null,
    recordar_en: f.recordar_en?.toISOString() ?? null,
    prioridad: f.prioridad,
    estado: f.estado,
    completada_en: f.completada_en?.toISOString() ?? null,
    origen_tipo: f.origen_tipo,
    origen_id: f.origen_id,
  });
}
