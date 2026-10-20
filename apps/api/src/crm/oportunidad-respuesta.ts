import { oportunidadSchema } from 'shared';
import type { Oportunidad } from '../generated/prisma/client.js';
export function datosOportunidad(f: Omit<Oportunidad, 'versiones_campos'>) {
  return oportunidadSchema.parse({
    id: f.id,
    empresa_id: f.empresa_id,
    creado_en: f.creado_en.toISOString(),
    actualizado_en: f.actualizado_en.toISOString(),
    eliminado_en: f.eliminado_en?.toISOString() ?? null,
    creado_por: f.creado_por,
    actualizado_por: f.actualizado_por,
    version: f.version,
    cliente_id: f.cliente_id,
    etapa_id: f.etapa_id,
    responsable_id: f.responsable_id,
    titulo: f.titulo,
    monto_estimado: f.monto_estimado?.toFixed(2) ?? null,
    cierre_estimado: f.cierre_estimado?.toISOString().slice(0, 10) ?? null,
    motivo_perdida: f.motivo_perdida,
    cerrada_en: f.cerrada_en?.toISOString() ?? null,
  });
}
