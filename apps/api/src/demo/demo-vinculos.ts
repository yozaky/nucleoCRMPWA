import type { INestApplicationContext } from '@nestjs/common';
import { BitacoraService } from '../common/bitacora.service.js';
import type { TenantContext } from '../common/tenant-context.js';
import { auditoriaDemo } from './demo-contexto.js';

export async function vincularCotizacionesDemo(
  app: INestApplicationContext,
  tenant: TenantContext,
) {
  const { empresa_id, usuario_id, membresia_id } = tenant.sesion;
  const slug = `demo-${usuario_id}`;
  // La función de la base comprueba el origen de las dos filas en la bitácora.
  const vinculadas = await tenant.db.$queryRaw<{ id: string }[]>`
    WITH candidatos AS (
      SELECT c.id AS cotizacion_id, o.id AS oportunidad_id,
        count(*) OVER (PARTITION BY c.id) AS oportunidades,
        count(*) OVER (PARTITION BY o.id) AS cotizaciones
      FROM public.empresa e
      JOIN public.cotizacion c ON c.empresa_id=e.id
      JOIN public.oportunidad o ON o.empresa_id=e.id
        AND o.cliente_id=c.cliente_id
      WHERE e.id=${empresa_id}::uuid AND e.slug=${slug}
        AND c.creado_por=${membresia_id}::uuid AND c.folio ~ '^COT-00000[1-6]$'
        AND c.oportunidad_id IS NULL AND c.eliminado_en IS NULL AND o.eliminado_en IS NULL
        AND public.es_vinculo_demo_inicial(e.id,c.id,o.id)
        AND NOT EXISTS (
          SELECT 1 FROM public.cotizacion otra
          WHERE otra.empresa_id=e.id AND otra.oportunidad_id=o.id AND otra.eliminado_en IS NULL
        )
    )
    UPDATE public.cotizacion c
    SET oportunidad_id=candidatos.oportunidad_id, actualizado_por=${membresia_id}::uuid
    FROM candidatos
    WHERE c.empresa_id=${empresa_id}::uuid AND c.id=candidatos.cotizacion_id
      AND candidatos.oportunidades=1 AND candidatos.cotizaciones=1
      AND c.oportunidad_id IS NULL AND c.eliminado_en IS NULL
    RETURNING c.id
  `;
  const bitacora = app.get(BitacoraService);
  for (const { id } of vinculadas) {
    await bitacora.registrar(
      { accion: 'actualizar', entidad_tipo: 'cotizacion', entidad_id: id },
      auditoriaDemo,
    );
  }
  return vinculadas.length;
}
