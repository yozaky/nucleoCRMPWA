import { panelVentasSchema } from 'shared';
import { Prisma } from '../generated/prisma/client.js';
import { permitePanel, propioPanel, type ContextoPanel } from './panel-acceso.js';
const D = Prisma.Decimal.clone({ precision: 40 });
export async function ventasPanel(c: ContextoPanel) {
  if (!permitePanel(c, 'ventas', 'ventas.ver', 'clientes.ver')) return null;
  const propios = c.alcance === 'propios' || propioPanel(c, 'ventas.ver');
  const clientesPropios = propioPanel(c, 'clientes.ver');
  const { fecha_corte: hoy, periodo, dias } = c.calendario;
  const filas = await c.db.$queryRaw<Array<{ fecha: string; total: string }>>`
    SELECT n.fecha_emision::text fecha,sum(n.total)::text total
    FROM nota_venta n JOIN cliente cl ON cl.empresa_id=n.empresa_id AND cl.id=n.cliente_id
    WHERE n.empresa_id=${c.empresa_id}::uuid AND n.estado='emitida' AND n.eliminado_en IS NULL
      AND n.moneda=(SELECT moneda FROM empresa WHERE id=n.empresa_id)
      AND cl.eliminado_en IS NULL AND cl.bloqueado_en IS NULL AND cl.anonimizado_en IS NULL
      AND (NOT ${propios}::boolean OR n.vendedor_id=${c.membresia_id}::uuid)
      AND (NOT ${clientesPropios}::boolean OR cl.responsable_id=${c.membresia_id}::uuid)
      AND n.fecha_emision>=${periodo.inicio_mes_anterior}::date AND n.fecha_emision<=${hoy}::date
    GROUP BY n.fecha_emision ORDER BY n.fecha_emision`;
  const actual = filas
    .filter((f) => f.fecha >= periodo.inicio_mes)
    .reduce((s, f) => s.plus(f.total), new D(0));
  const anterior = filas
    .filter((f) => f.fecha < periodo.inicio_mes)
    .reduce((s, f) => s.plus(f.total), new D(0));
  const porDia = new Map(filas.map((f) => [f.fecha, f.total]));
  return panelVentasSchema.parse({
    mes_actual: actual.toFixed(2),
    mes_anterior: anterior.toFixed(2),
    variacion_pct: anterior.isZero()
      ? null
      : actual.minus(anterior).div(anterior).times(100).toFixed(2),
    serie: dias.map((fecha) => ({ fecha, total: new D(porDia.get(fecha) ?? 0).toFixed(2) })),
  });
}
