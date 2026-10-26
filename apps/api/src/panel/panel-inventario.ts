import { panelInventarioSchema } from 'shared';
import { permitePanel, type ContextoPanel } from './panel-acceso.js';
export async function inventarioPanel(c: ContextoPanel) {
  if (!permitePanel(c, 'inventario', 'inventario.ver')) return null;
  const [f] = await c.db.$queryRaw<Array<{ bajo_minimo: number }>>`
    SELECT count(*)::int bajo_minimo FROM producto p
    WHERE p.empresa_id=${c.empresa_id}::uuid AND p.activo AND p.eliminado_en IS NULL
      AND p.controla_inventario AND p.stock_minimo IS NOT NULL
      AND EXISTS(SELECT 1 FROM almacen a LEFT JOIN existencia e
        ON e.empresa_id=a.empresa_id AND e.almacen_id=a.id AND e.producto_id=p.id
        WHERE a.empresa_id=p.empresa_id AND a.activo AND a.eliminado_en IS NULL
          AND COALESCE(e.cantidad,0)<p.stock_minimo)`;
  return panelInventarioSchema.parse({ ...f, alcance: 'todos' });
}
