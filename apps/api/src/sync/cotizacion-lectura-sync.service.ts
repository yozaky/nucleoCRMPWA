import { Injectable } from '@nestjs/common';
import { jsonObjetoSchema } from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { CotizacionesService } from '../cotizaciones/cotizaciones.service.js';
import { copiaCotizacionSync } from '../cotizaciones/cotizacion-copia-sync.js';
import type { ConsultaLector, ContextoLectura, FilaSync } from './lectores-sync.js';

@Injectable()
export class CotizacionLecturaSyncService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly cotizaciones: CotizacionesService,
  ) {}

  async pagina(q: ConsultaLector, c: ContextoLectura): Promise<FilaSync[]> {
    // La descarga incremental se incorpora en T6.1e7.
    if (!q.bootstrap) return [];
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const clientesPropios =
      c.perfil.permisos.find((p) => p.clave === 'clientes.ver')?.alcance === 'propios';
    const ventasPropias =
      c.perfil.permisos.find((p) => p.clave === 'ventas.ver')?.alcance === 'propios';
    const filas = await this.tenant.db.$queryRaw<
      Array<{ id: string; version: number; marca: string }>
    >`
      WITH padres AS (
        SELECT id FROM cliente WHERE empresa_id=${empresa_id}::uuid
          AND eliminado_en IS NULL AND bloqueado_en IS NULL AND anonimizado_en IS NULL
          AND (NOT ${clientesPropios}::boolean OR responsable_id=${membresia_id}::uuid)
          AND actualizado_en<=${q.hasta}::timestamptz
        ORDER BY actualizado_en,id LIMIT ${c.suscripcion.limites.clientes.maximo}::int
      ), filas AS (
        SELECT h.id,h.version,GREATEST(h.actualizado_en,c.actualizado_en,
          (SELECT max(p.actualizado_en) FROM cotizacion_partida p WHERE p.empresa_id=h.empresa_id AND p.cotizacion_id=h.id)) orden
        FROM cotizacion h JOIN cliente c ON c.empresa_id=h.empresa_id AND c.id=h.cliente_id
        WHERE h.empresa_id=${empresa_id}::uuid AND h.eliminado_en IS NULL
          AND h.cliente_id IN (SELECT id FROM padres)
          AND (NOT ${ventasPropias}::boolean OR h.vendedor_id=${membresia_id}::uuid)
          AND (h.estado IN ('borrador','enviada','aceptada') OR h.fecha_emision >=
            ((${q.hasta}::timestamptz AT TIME ZONE (SELECT zona_horaria FROM empresa WHERE id=${empresa_id}::uuid))::date-90))
      ) SELECT id,version,to_char(orden AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') marca
        FROM filas WHERE orden<=${q.hasta}::timestamptz
          AND (${q.marca}::timestamptz IS NULL OR (orden,id)>(${q.marca}::timestamptz,${q.id}::uuid))
        ORDER BY orden,id LIMIT ${q.limit}`;
    const cambios: FilaSync[] = [];
    for (const f of filas) {
      const detalle = await this.cotizaciones.copiaParaDescarga(f.id);
      if (detalle.cotizacion.version !== f.version)
        throw new ProblemException(
          409,
          'ESTADO_INVALIDO',
          'La cotización cambió durante la descarga. Vuelve a sincronizar.',
        );
      cambios.push({
        marca: f.marca,
        cambio: {
          entidad: 'cotizacion',
          accion: 'upsert',
          id: f.id,
          version: f.version,
          marca: f.marca,
          datos: jsonObjetoSchema.parse(copiaCotizacionSync(detalle)),
        },
      });
    }
    return cambios;
  }
}
