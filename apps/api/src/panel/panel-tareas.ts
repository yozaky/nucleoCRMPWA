import { panelTareasSchema } from 'shared';
import { permitePanel, propioPanel, type ContextoPanel } from './panel-acceso.js';
export async function tareasPanel(c: ContextoPanel) {
  if (
    !permitePanel(c, 'crm', 'crm.tareas', 'clientes.ver') ||
    !c.capacidades.includes('crm_avanzado')
  )
    return null;
  const propios = c.alcance === 'propios' || propioPanel(c, 'crm.tareas');
  const clientesPropios = propioPanel(c, 'clientes.ver');
  const [f] = await c.db.$queryRaw<Array<{ hoy: number }>>`
    SELECT count(*)::int hoy FROM tarea t
    LEFT JOIN cliente cl ON cl.empresa_id=t.empresa_id AND cl.id=t.cliente_id
    WHERE t.empresa_id=${c.empresa_id}::uuid AND t.eliminado_en IS NULL AND t.estado='pendiente'
      AND t.vence_en>=(${c.calendario.fecha_corte}::date::timestamp AT TIME ZONE ${c.zona_horaria})
      AND t.vence_en<((${c.calendario.fecha_corte}::date+1)::timestamp AT TIME ZONE ${c.zona_horaria})
      AND (NOT ${propios}::boolean OR t.asignada_a=${c.membresia_id}::uuid)
      AND (t.cliente_id IS NULL OR (cl.id IS NOT NULL AND cl.eliminado_en IS NULL
        AND cl.bloqueado_en IS NULL AND cl.anonimizado_en IS NULL
        AND (NOT ${clientesPropios}::boolean OR cl.responsable_id=${c.membresia_id}::uuid)))`;
  return panelTareasSchema.parse({ ...f, alcance: propios ? 'propios' : 'todos' });
}
