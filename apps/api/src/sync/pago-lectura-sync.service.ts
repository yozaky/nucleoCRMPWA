import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ZodError } from 'zod';
import { jsonObjetoSchema, pagoCopiaSyncSchema } from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { PagosConsultaService } from '../pagos/pagos-consulta.service.js';
import type { ConsultaLector, ContextoLectura, FilaSync } from './lectores-sync.js';

@Injectable()
export class PagoLecturaSyncService {
  private readonly logger = new Logger(PagoLecturaSyncService.name);
  constructor(
    private readonly tenant: TenantContext,
    private readonly pagos: PagosConsultaService,
  ) {}

  async pagina(q: ConsultaLector, c: ContextoLectura): Promise<FilaSync[]> {
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const clientesPropios =
      c.perfil.permisos.find((p) => p.clave === 'clientes.ver')?.alcance === 'propios';
    const cobrosPropios =
      c.perfil.permisos.find((p) => p.clave === 'cobranza.ver')?.alcance === 'propios';
    const filas = await this.tenant.db.$queryRaw<
      Array<{ id: string; version: number; marca: string; retirada: boolean }>
    >`
      WITH padres AS (
        SELECT id FROM cliente WHERE empresa_id=${empresa_id}::uuid
          AND eliminado_en IS NULL AND bloqueado_en IS NULL AND anonimizado_en IS NULL
          AND (NOT ${clientesPropios}::boolean OR responsable_id=${membresia_id}::uuid)
          AND actualizado_en<=${q.hasta}::timestamptz
        ORDER BY actualizado_en,id LIMIT ${c.suscripcion.limites.clientes.maximo}::int
      ), base AS (
        SELECT p.*,c.actualizado_en cliente_actualizado_en,
          (p.eliminado_en IS NOT NULL OR c.eliminado_en IS NOT NULL OR c.bloqueado_en IS NOT NULL OR c.anonimizado_en IS NOT NULL) retirada_privacidad,
          (NOT (p.estado='aplicado' AND p.monto>p.monto_aplicado) AND p.fecha_pago<
            (${q.hasta}::timestamptz AT TIME ZONE e.zona_horaria)::date-90) fuera_ventana,
          ((p.fecha_pago+91)::timestamp AT TIME ZONE e.zona_horaria) fin_ventana
        FROM pago p JOIN cliente c ON c.empresa_id=p.empresa_id AND c.id=p.cliente_id
          JOIN empresa e ON e.id=p.empresa_id
        WHERE p.empresa_id=${empresa_id}::uuid
          AND (NOT ${clientesPropios}::boolean OR c.responsable_id=${membresia_id}::uuid)
          AND (NOT ${cobrosPropios}::boolean OR p.creado_por=${membresia_id}::uuid)
      ), filas AS (
        SELECT p.id,p.version,(p.retirada_privacidad OR p.fuera_ventana) retirada,
          GREATEST(p.actualizado_en,p.cliente_actualizado_en,
            CASE WHEN p.fuera_ventana THEN p.fin_ventana ELSE p.actualizado_en END,
            (SELECT max(a.actualizado_en) FROM pago_aplicacion a WHERE a.empresa_id=p.empresa_id AND a.pago_id=p.id)) orden
        FROM base p WHERE (NOT ${q.bootstrap}::boolean OR
          (NOT p.retirada_privacidad AND NOT p.fuera_ventana AND p.cliente_id IN (SELECT id FROM padres)))
      ) SELECT id,version,retirada,to_char(orden AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') marca
        FROM filas WHERE orden<=${q.hasta}::timestamptz
          AND (${q.desde}::timestamptz IS NULL OR orden>=${q.desde}::timestamptz)
          AND (${q.marca}::timestamptz IS NULL OR (orden,id)>(${q.marca}::timestamptz,${q.id}::uuid))
        ORDER BY orden,id LIMIT ${q.limit}`;
    const cambios: FilaSync[] = [];
    for (const f of filas) {
      if (f.retirada) {
        cambios.push({
          marca: f.marca,
          cambio: {
            entidad: 'pago',
            accion: 'delete',
            id: f.id,
            version: f.version,
            marca: f.marca,
            datos: null,
          },
        });
        continue;
      }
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
        // Una copia que viola el esquema compartido no tumba la página; ver cotización.
        if (error instanceof ZodError) {
          this.logger.error(
            `La copia del pago ${f.id} no coincide con el esquema; se omite la fila: ${JSON.stringify(error.issues)}`,
          );
          continue;
        }
        throw error;
      }
    }
    return cambios;
  }
}
