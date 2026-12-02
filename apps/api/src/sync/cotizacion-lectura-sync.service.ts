import { Injectable, Logger } from '@nestjs/common';
import { TenantContext } from '../common/tenant-context.js';
import { copiaCotizacionSync } from '../cotizaciones/cotizacion-copia-sync.js';
import { datosCotizacion, datosCotizacionPartida } from '../cotizaciones/cotizacion-respuesta.js';
import type { Cotizacion, CotizacionPartida } from '../generated/prisma/client.js';
import {
  cargarPartidasSync,
  copiarDocumentosSync,
  type ReferenciaDocumentoSync,
} from './copias-lectura-sync.js';
import type { ConsultaLector, ContextoLectura, FilaSync } from './lectores-sync.js';

@Injectable()
export class CotizacionLecturaSyncService {
  private readonly logger = new Logger(CotizacionLecturaSyncService.name);
  constructor(private readonly tenant: TenantContext) {}

  async pagina(q: ConsultaLector, c: ContextoLectura): Promise<FilaSync[]> {
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const clientesPropios =
      c.perfil.permisos.find((p) => p.clave === 'clientes.ver')?.alcance === 'propios';
    const ventasPropias =
      c.perfil.permisos.find((p) => p.clave === 'ventas.ver')?.alcance === 'propios';
    const filas = await this.tenant.db.$queryRaw<ReferenciaDocumentoSync[]>`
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
        SELECT h.id,h.cliente_id,h.version,(h.retirada_privacidad OR h.fuera_ventana) retirada,
          GREATEST(h.actualizado_en,h.cliente_actualizado_en,
            CASE WHEN h.fuera_ventana THEN h.fin_ventana ELSE h.actualizado_en END,
            (SELECT max(p.actualizado_en) FROM cotizacion_partida p WHERE p.empresa_id=h.empresa_id AND p.cotizacion_id=h.id),
            (SELECT max(n.actualizado_en) FROM nota_venta n WHERE n.empresa_id=h.empresa_id AND n.cotizacion_id=h.id)) orden
        FROM base h WHERE (NOT ${q.bootstrap}::boolean OR
          (NOT h.retirada_privacidad AND NOT h.fuera_ventana AND h.cliente_id IN (SELECT id FROM padres)))
      ) SELECT id,cliente_id,version,retirada,to_char(orden AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') marca
        FROM filas WHERE orden<=${q.hasta}::timestamptz
          AND (${q.desde}::timestamptz IS NULL OR orden>=${q.desde}::timestamptz)
          AND (${q.marca}::timestamptz IS NULL OR (orden,id)>(${q.marca}::timestamptz,${q.id}::uuid))
        ORDER BY orden,id LIMIT ${q.limit}`;
    return copiarDocumentosSync<Cotizacion, CotizacionPartida>({
      tenant: this.tenant,
      entidad: 'cotizacion',
      filas,
      clientesPropios,
      documentosPropios: ventasPropias,
      cargar: (ids) => cargarPartidasSync<CotizacionPartida>(this.tenant, 'cotizacion', ids),
      documento: (p) => p.cotizacion_id,
      proyectar: ({ cliente_nombre, nota_convertida_id, ...f }, partidas) => {
        return copiaCotizacionSync({
          cotizacion: datosCotizacion(f),
          cliente_nombre,
          partidas: partidas.map(datosCotizacionPartida),
          nota_venta_id: nota_convertida_id,
        });
      },
      logger: this.logger,
    });
  }
}
