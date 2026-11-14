import { Injectable, Logger } from '@nestjs/common';
import { ZodError } from 'zod';
import { jsonObjetoSchema } from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { CotizacionesService } from '../cotizaciones/cotizaciones.service.js';
import { copiaCotizacionSync } from '../cotizaciones/cotizacion-copia-sync.js';
import type { ConsultaLector, ContextoLectura, FilaSync } from './lectores-sync.js';

@Injectable()
export class CotizacionLecturaSyncService {
  private readonly logger = new Logger(CotizacionLecturaSyncService.name);
  constructor(
    private readonly tenant: TenantContext,
    private readonly cotizaciones: CotizacionesService,
  ) {}

  async pagina(q: ConsultaLector, c: ContextoLectura): Promise<FilaSync[]> {
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const clientesPropios =
      c.perfil.permisos.find((p) => p.clave === 'clientes.ver')?.alcance === 'propios';
    const ventasPropias =
      c.perfil.permisos.find((p) => p.clave === 'ventas.ver')?.alcance === 'propios';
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
        SELECT h.*,c.actualizado_en cliente_actualizado_en,
          (h.eliminado_en IS NOT NULL OR c.eliminado_en IS NOT NULL OR c.bloqueado_en IS NOT NULL OR c.anonimizado_en IS NOT NULL) retirada_privacidad,
          (h.estado NOT IN ('borrador','enviada','aceptada') AND h.fecha_emision <
            ((${q.hasta}::timestamptz AT TIME ZONE e.zona_horaria)::date-90)) fuera_ventana,
          ((h.fecha_emision+91)::timestamp AT TIME ZONE e.zona_horaria) fin_ventana
        FROM cotizacion h JOIN cliente c ON c.empresa_id=h.empresa_id AND c.id=h.cliente_id
          JOIN empresa e ON e.id=h.empresa_id
        WHERE h.empresa_id=${empresa_id}::uuid
          AND (NOT ${clientesPropios}::boolean OR c.responsable_id=${membresia_id}::uuid)
          AND (NOT ${ventasPropias}::boolean OR h.vendedor_id=${membresia_id}::uuid)
      ), filas AS (
        SELECT h.id,h.version,(h.retirada_privacidad OR h.fuera_ventana) retirada,
          GREATEST(h.actualizado_en,h.cliente_actualizado_en,
            CASE WHEN h.fuera_ventana THEN h.fin_ventana ELSE h.actualizado_en END,
            (SELECT max(p.actualizado_en) FROM cotizacion_partida p WHERE p.empresa_id=h.empresa_id AND p.cotizacion_id=h.id),
            (SELECT max(n.actualizado_en) FROM nota_venta n WHERE n.empresa_id=h.empresa_id AND n.cotizacion_id=h.id)) orden
        FROM base h WHERE (NOT ${q.bootstrap}::boolean OR
          (NOT h.retirada_privacidad AND NOT h.fuera_ventana AND h.cliente_id IN (SELECT id FROM padres)))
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
            entidad: 'cotizacion',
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
      } catch (error) {
        // Una fila cuyo contenido viola la copia compartida (por ejemplo una cabecera
        // sembrada con totales a mano) no tumba la página: se omite y se registra sin
        // datos personales; el dispositivo conserva su copia anterior hasta corregir.
        if (error instanceof ZodError) {
          this.logger.error(
            `La copia de la cotización ${f.id} no coincide con el esquema; se omite la fila: ${JSON.stringify(error.issues)}`,
          );
          continue;
        }
        throw error;
      }
    }
    return cambios;
  }
}
