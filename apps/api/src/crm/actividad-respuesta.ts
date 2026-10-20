import { actividadSchema } from 'shared';
import type { Actividad } from '../generated/prisma/client.js';
export function datosActividad(f: Actividad) {
  return actividadSchema.parse({
    id: f.id,
    empresa_id: f.empresa_id,
    creado_en: f.creado_en.toISOString(),
    actualizado_en: f.actualizado_en.toISOString(),
    creado_por: f.creado_por,
    actualizado_por: f.actualizado_por,
    version: f.version,
    cliente_id: f.cliente_id,
    autor_id: f.autor_id,
    tipo: f.tipo,
    resumen: f.resumen,
    ref_tipo: f.ref_tipo,
    ref_id: f.ref_id,
    ocurrio_en: f.ocurrio_en.toISOString(),
  });
}
