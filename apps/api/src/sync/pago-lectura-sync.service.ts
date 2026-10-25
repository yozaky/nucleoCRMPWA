import { Injectable, NotFoundException } from '@nestjs/common';
import { jsonObjetoSchema, pagoCopiaSyncSchema } from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { PagosConsultaService } from '../pagos/pagos-consulta.service.js';
import type { ConsultaLector, ContextoLectura, FilaSync } from './lectores-sync.js';

@Injectable()
export class PagoLecturaSyncService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly pagos: PagosConsultaService,
  ) {}

  async pagina(q: ConsultaLector, c: ContextoLectura): Promise<FilaSync[]> {
    // La actualización incremental se incorpora en T7.1q3, antes de conectar vistas locales.
    if (!q.bootstrap) return [];
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const clientesPropios =
      c.perfil.permisos.find((p) => p.clave === 'clientes.ver')?.alcance === 'propios';
    const cobrosPropios =
      c.perfil.permisos.find((p) => p.clave === 'cobranza.ver')?.alcance === 'propios';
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
        SELECT p.id,p.version,GREATEST(p.actualizado_en,c.actualizado_en) orden
        FROM pago p JOIN cliente c ON c.empresa_id=p.empresa_id AND c.id=p.cliente_id
          JOIN empresa e ON e.id=p.empresa_id
        WHERE p.empresa_id=${empresa_id}::uuid AND p.eliminado_en IS NULL
          AND p.cliente_id IN (SELECT id FROM padres)
          AND (NOT ${cobrosPropios}::boolean OR p.creado_por=${membresia_id}::uuid)
          AND ((p.estado='aplicado' AND p.monto>p.monto_aplicado) OR
            p.fecha_pago>=(${q.hasta}::timestamptz AT TIME ZONE e.zona_horaria)::date-90)
      ) SELECT id,version,to_char(orden AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') marca
        FROM filas WHERE orden<=${q.hasta}::timestamptz
          AND (${q.marca}::timestamptz IS NULL OR (orden,id)>(${q.marca}::timestamptz,${q.id}::uuid))
        ORDER BY orden,id LIMIT ${q.limit}`;
    const cambios: FilaSync[] = [];
    for (const f of filas) {
      try {
        const d = await this.pagos.consultar(f.id);
        if (d.pago.version !== f.version) throw new NotFoundException();
        cambios.push({
          marca: f.marca,
          cambio: {
            entidad: 'pago',
            accion: 'upsert',
            id: f.id,
            version: f.version,
            marca: f.marca,
            datos: jsonObjetoSchema.parse(
              pagoCopiaSyncSchema.parse({ ...d.pago, aplicaciones: d.aplicaciones }),
            ),
          },
        });
      } catch (error) {
        if (error instanceof NotFoundException)
          throw new ProblemException(
            409,
            'ESTADO_INVALIDO',
            'El recibo o su acceso cambió durante la descarga. Vuelve a sincronizar.',
          );
        throw error;
      }
    }
    return cambios;
  }
}
