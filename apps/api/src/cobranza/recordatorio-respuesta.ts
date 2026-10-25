import { recordatorioCobroSchema } from 'shared';
import type { RecordatorioCobro } from '../generated/prisma/client.js';
export function datosRecordatorio(f: RecordatorioCobro) {
  return recordatorioCobroSchema.parse({
    ...f,
    creado_en: f.creado_en.toISOString(),
    actualizado_en: f.actualizado_en.toISOString(),
    eliminado_en: f.eliminado_en?.toISOString() ?? null,
    programado_para: f.programado_para.toISOString().slice(0, 10),
    atendido_en: f.atendido_en?.toISOString() ?? null,
  });
}
