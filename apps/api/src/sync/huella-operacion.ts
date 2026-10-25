import { createHash } from 'node:crypto';
import type { OperacionPush } from 'shared';
function ordenar(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(ordenar);
  if (valor !== null && typeof valor === 'object')
    return Object.fromEntries(
      Object.entries(valor)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, ordenar(v)]),
    );
  return valor;
}
/** Las fechas de transporte no modifican una captura; las matrices sí conservan su orden. */
export function huellaOperacionPago(op: OperacionPush): string {
  return createHash('sha256')
    .update(
      JSON.stringify(
        ordenar({
          tipo: op.tipo,
          entidad: op.entidad,
          entidad_id: op.entidad_id,
          base_version: op.base_version,
          datos: op.datos,
        }),
      ),
    )
    .digest('hex');
}
