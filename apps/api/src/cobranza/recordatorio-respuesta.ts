import { recordatorioCobroSchema } from 'shared';
import type { RecordatorioCobro } from '../generated/prisma/client.js';
export function datosRecordatorio(f: RecordatorioCobro) {
  return recordatorioCobroSchema.parse({
    id: f.id,
    empresa_id: f.empresa_id,
    creado_por: f.creado_por,
    actualizado_por: f.actualizado_por,
    version: f.version,
    nota_venta_id: f.nota_venta_id,
    cliente_id: f.cliente_id,
    destinatario_id: f.destinatario_id,
    tipo: f.tipo,
    canal: f.canal,
    estado: f.estado,
    mensaje_sugerido: f.mensaje_sugerido,
    creado_en: f.creado_en.toISOString(),
    actualizado_en: f.actualizado_en.toISOString(),
    eliminado_en: f.eliminado_en?.toISOString() ?? null,
    programado_para: f.programado_para.toISOString().slice(0, 10),
    atendido_en: f.atendido_en?.toISOString() ?? null,
  });
}
