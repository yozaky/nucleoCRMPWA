import { panelCotizacionesSchema } from 'shared';
import { Prisma } from '../generated/prisma/client.js';
import { permitePanel, propioPanel, type ContextoPanel } from './panel-acceso.js';
const D = Prisma.Decimal.clone({ precision: 40 });
export async function cotizacionesPanel(c: ContextoPanel) {
  if (!permitePanel(c, 'ventas', 'ventas.ver', 'clientes.ver')) return null;
  const propios = c.alcance === 'propios' || propioPanel(c, 'ventas.ver');
  const clientesPropios = propioPanel(c, 'clientes.ver');
  const hoy = c.calendario.fecha_corte,
    inicio = c.calendario.periodo.inicio_mes;
  const [f] = await c.db.$queryRaw<
    Array<{ abiertas: number; evaluadas_mes: number; ganadas_mes: number }>
  >`
    SELECT count(*) FILTER(WHERE q.estado='enviada' AND (q.vigencia_hasta IS NULL OR q.vigencia_hasta>=${hoy}::date))::int abiertas,
      count(*) FILTER(WHERE q.estado<>'borrador' AND q.fecha_emision BETWEEN ${inicio}::date AND ${hoy}::date)::int evaluadas_mes,
      count(*) FILTER(WHERE q.estado IN ('aceptada','convertida') AND q.fecha_emision BETWEEN ${inicio}::date AND ${hoy}::date)::int ganadas_mes
    FROM cotizacion q JOIN cliente cl ON cl.empresa_id=q.empresa_id AND cl.id=q.cliente_id
    WHERE q.empresa_id=${c.empresa_id}::uuid AND q.eliminado_en IS NULL
      AND cl.eliminado_en IS NULL AND cl.bloqueado_en IS NULL AND cl.anonimizado_en IS NULL
      AND (NOT ${propios}::boolean OR q.vendedor_id=${c.membresia_id}::uuid)
      AND (NOT ${clientesPropios}::boolean OR cl.responsable_id=${c.membresia_id}::uuid)`;
  if (!f) throw new Error('No se pudo calcular el resumen de cotizaciones.');
  return panelCotizacionesSchema.parse({
    ...f,
    cierre_pct:
      f.evaluadas_mes === 0
        ? null
        : new D(f.ganadas_mes).div(f.evaluadas_mes).times(100).toFixed(2),
  });
}
