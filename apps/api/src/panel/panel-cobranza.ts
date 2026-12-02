import { panelCobranzaSchema } from 'shared';
import { permitePanel, propioPanel, type ContextoPanel } from './panel-acceso.js';
export async function cobranzaPanel(c: ContextoPanel) {
  if (!permitePanel(c, 'ventas', 'cobranza.ver', 'clientes.ver')) return null;
  const propios = c.alcance === 'propios' || propioPanel(c, 'cobranza.ver');
  const clientesPropios = propioPanel(c, 'clientes.ver');
  const [fila] = await c.db.$queryRaw<Array<{ pendiente: string; vencida: string }>>`
    SELECT COALESCE(sum(n.saldo),0)::numeric(20,2)::text pendiente,
      COALESCE(sum(n.saldo) FILTER(WHERE n.fecha_vencimiento<${c.calendario.fecha_corte}::date),0)::numeric(20,2)::text vencida
    FROM nota_venta n JOIN cliente cl ON cl.empresa_id=n.empresa_id AND cl.id=n.cliente_id
    WHERE n.empresa_id=${c.empresa_id}::uuid AND n.estado='emitida' AND n.eliminado_en IS NULL AND n.saldo>0
      AND n.moneda=(SELECT moneda FROM empresa WHERE id=n.empresa_id)
      AND cl.eliminado_en IS NULL AND cl.bloqueado_en IS NULL AND cl.anonimizado_en IS NULL
      AND (NOT ${propios}::boolean OR n.vendedor_id=${c.membresia_id}::uuid)
      AND (NOT ${clientesPropios}::boolean OR cl.responsable_id=${c.membresia_id}::uuid)`;
  return panelCobranzaSchema.parse(fila);
}
