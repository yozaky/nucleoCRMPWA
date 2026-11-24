import type { HistorialNegocioConsulta, HistorialNegocioRespuesta } from 'shared';
import { historialNegocioRespuestaSchema } from 'shared';
import { Prisma } from '../generated/prisma/client.js';

const fuentes = {
  clientes: Prisma.sql`SELECT id, empresa_id, eliminado_en, nombre AS titulo,
    NULL::text AS detalle, creado_en AS fecha FROM cliente
    WHERE bloqueado_en IS NULL AND anonimizado_en IS NULL`,
  productos: Prisma.sql`SELECT id, empresa_id, eliminado_en, nombre AS titulo,
    sku AS detalle, creado_en AS fecha FROM producto`,
  cotizaciones: Prisma.sql`SELECT id, empresa_id, eliminado_en, folio AS titulo,
    estado AS detalle, creado_en AS fecha FROM cotizacion`,
  pedidos: Prisma.sql`SELECT id, empresa_id, eliminado_en, folio AS titulo,
    estado AS detalle, creado_en AS fecha FROM pedido`,
  notas_venta: Prisma.sql`SELECT id, empresa_id, eliminado_en, folio AS titulo,
    estado AS detalle, creado_en AS fecha FROM nota_venta`,
  pagos: Prisma.sql`SELECT id, empresa_id, eliminado_en, folio_recibo AS titulo,
    estado AS detalle, creado_en AS fecha FROM pago`,
  movimientos_inventario: Prisma.sql`SELECT m.id, m.empresa_id, NULL AS eliminado_en,
    p.nombre AS titulo, concat(replace(m.tipo, '_', ' '), ' · ', trim_scale(m.cantidad)) AS detalle,
    m.ocurrio_en AS fecha
    FROM movimiento_inventario m JOIN producto p ON p.empresa_id = m.empresa_id AND p.id = m.producto_id`,
  oportunidades: Prisma.sql`SELECT id, empresa_id, eliminado_en, titulo,
    NULL::text AS detalle, creado_en AS fecha FROM oportunidad`,
  tareas: Prisma.sql`SELECT id, empresa_id, eliminado_en, titulo,
    estado AS detalle, creado_en AS fecha FROM tarea`,
  notas: Prisma.sql`SELECT id, empresa_id, eliminado_en, contenido AS titulo,
    NULL::text AS detalle, creado_en AS fecha FROM nota`,
  actividades: Prisma.sql`SELECT a.id, a.empresa_id, c.eliminado_en, a.resumen AS titulo,
    NULL::text AS detalle, a.ocurrio_en AS fecha
    FROM actividad a JOIN cliente c ON c.empresa_id = a.empresa_id AND c.id = a.cliente_id
    WHERE c.bloqueado_en IS NULL AND c.anonimizado_en IS NULL`,
} satisfies Record<HistorialNegocioConsulta['tipo'], Prisma.Sql>;

export async function consultarHistorialNegocio(
  db: Prisma.TransactionClient,
  empresaId: string,
  consulta: HistorialNegocioConsulta,
): Promise<HistorialNegocioRespuesta> {
  const cantidad = 20;
  const despues = consulta.cursor ? Prisma.sql`AND id < ${consulta.cursor}::uuid` : Prisma.empty;
  const filas = await db.$queryRaw<
    Array<{ id: string; titulo: string; detalle: string | null; fecha: Date }>
  >`
    SELECT id::text, left(titulo, 200) AS titulo, left(detalle, 200) AS detalle, fecha
    FROM (${fuentes[consulta.tipo]}) AS historial
    WHERE empresa_id = ${empresaId}::uuid AND eliminado_en IS NULL ${despues}
    ORDER BY historial.id DESC
    LIMIT ${cantidad + 1}
  `;
  const datos = filas
    .slice(0, cantidad)
    .map((fila) => ({ ...fila, fecha: fila.fecha.toISOString() }));
  return historialNegocioRespuestaSchema.parse({
    datos,
    siguiente_cursor: filas.length > cantidad ? (datos.at(-1)?.id ?? null) : null,
  });
}
