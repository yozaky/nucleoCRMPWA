import { type Logger } from '@nestjs/common';
import { jsonObjetoSchema } from 'shared';
import { ZodError } from 'zod';
import { ProblemException } from '../common/problem-details.filter.js';
import type { TenantContext } from '../common/tenant-context.js';
import { Prisma } from '../generated/prisma/client.js';
import type { FilaSync } from './lectores-sync.js';

const tablas = {
  cotizacion: Prisma.sql`cotizacion`,
  pedido: Prisma.sql`pedido`,
  nota_venta: Prisma.sql`nota_venta`,
  pago: Prisma.sql`pago`,
};

export interface ReferenciaDocumentoSync {
  id: string;
  cliente_id: string;
  version: number;
  marca: string;
  retirada: boolean;
}

type Cabecera = Pick<ReferenciaDocumentoSync, 'id' | 'cliente_id' | 'version'>;
type ReferenciasCabecera = { cliente_nombre: string; nota_convertida_id: string | null };

const partidas = {
  cotizacion: { tabla: Prisma.sql`cotizacion_partida`, referencia: Prisma.sql`cotizacion_id` },
  pedido: { tabla: Prisma.sql`pedido_partida`, referencia: Prisma.sql`pedido_id` },
  nota_venta: { tabla: Prisma.sql`nota_venta_partida`, referencia: Prisma.sql`nota_venta_id` },
};

export function cargarPartidasSync<T>(
  tenant: TenantContext,
  entidad: keyof typeof partidas,
  ids: string[],
) {
  const { tabla, referencia } = partidas[entidad];
  return tenant.db.$queryRaw<T[]>`
    SELECT p.* FROM unnest(${ids}::uuid[]) AS documento(id)
    CROSS JOIN LATERAL (
      SELECT * FROM ${tabla}
      WHERE empresa_id=${tenant.sesion.empresa_id}::uuid AND ${referencia}=documento.id
        AND eliminado_en IS NULL ORDER BY orden,id LIMIT 101
    ) p ORDER BY p.orden,p.id`;
}

function cambioConcurrente() {
  return new ProblemException(
    409,
    'ESTADO_INVALIDO',
    'El documento o su acceso cambió durante la descarga. Vuelve a sincronizar.',
  );
}

async function bloquear<T extends Cabecera>(
  tenant: TenantContext,
  entidad: keyof typeof tablas,
  referencias: ReferenciaDocumentoSync[],
  clientesPropios: boolean,
  documentosPropios: boolean,
) {
  const { empresa_id, membresia_id } = tenant.sesion;
  const clientes = [...new Set(referencias.map((r) => r.cliente_id))];
  const ids = referencias.map((r) => r.id);
  // Los escritores toman el cliente antes del documento. La baja o reasignación
  // debe esperar a que se confirme la copia o quedar visible antes de proyectarla.
  const padres = await tenant.db.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM cliente WHERE empresa_id=${empresa_id}::uuid AND id=ANY(${clientes}::uuid[])
      AND eliminado_en IS NULL AND bloqueado_en IS NULL AND anonimizado_en IS NULL
      AND (NOT ${clientesPropios}::boolean OR responsable_id=${membresia_id}::uuid)
    ORDER BY id FOR SHARE`;
  if (padres.length !== clientes.length) throw cambioConcurrente();
  const responsable = entidad === 'pago' ? Prisma.sql`h.creado_por` : Prisma.sql`h.vendedor_id`;
  const vinculada =
    entidad === 'cotizacion'
      ? Prisma.sql`LEFT JOIN nota_venta n ON n.empresa_id=h.empresa_id AND n.cotizacion_id=h.id`
      : entidad === 'pedido'
        ? Prisma.sql`LEFT JOIN nota_venta n ON n.empresa_id=h.empresa_id AND n.pedido_id=h.id`
        : null;
  const actuales = await tenant.db.$queryRaw<Array<T & ReferenciasCabecera>>`
    SELECT h.*, c.nombre cliente_nombre, ${vinculada ? Prisma.sql`n.id` : Prisma.sql`NULL`} nota_convertida_id
    FROM ${tablas[entidad]} h
    JOIN cliente c ON c.empresa_id=h.empresa_id AND c.id=h.cliente_id
    ${vinculada ?? Prisma.empty}
    WHERE h.empresa_id=${empresa_id}::uuid AND h.id=ANY(${ids}::uuid[]) AND h.eliminado_en IS NULL
      AND (NOT ${documentosPropios}::boolean OR ${responsable}=${membresia_id}::uuid)
    ORDER BY h.id FOR SHARE OF h`;
  const porId = new Map(actuales.map((f) => [f.id, f]));
  if (
    referencias.some((r) => {
      const a = porId.get(r.id);
      return a?.version !== r.version || a.cliente_id !== r.cliente_id;
    })
  )
    throw cambioConcurrente();
  return porId;
}

/** Conserva el orden del cursor. Las bajas se proyectan sin leer datos privados. */
export async function copiarDocumentosSync<T extends Cabecera, P>(opciones: {
  tenant: TenantContext;
  entidad: keyof typeof tablas;
  filas: ReferenciaDocumentoSync[];
  clientesPropios: boolean;
  documentosPropios: boolean;
  cargar: (ids: string[]) => Promise<P[]>;
  documento: (partida: P) => string;
  proyectar: (f: T & ReferenciasCabecera, partidas: P[]) => unknown;
  logger: Logger;
}): Promise<FilaSync[]> {
  const {
    tenant,
    entidad,
    filas,
    clientesPropios,
    documentosPropios,
    cargar,
    documento,
    proyectar,
    logger,
  } = opciones;
  const activas = filas.filter((f) => !f.retirada);
  const porId = activas.length
    ? await bloquear<T>(tenant, entidad, activas, clientesPropios, documentosPropios)
    : new Map<string, T & ReferenciasCabecera>();
  const grupos = new Map<string, P[]>();
  if (porId.size) {
    for (const partida of await cargar(activas.map((f) => f.id))) {
      const id = documento(partida);
      const grupo = grupos.get(id);
      if (grupo) grupo.push(partida);
      else grupos.set(id, [partida]);
    }
  }
  const cambios: FilaSync[] = [];
  for (const { id, version, marca, retirada } of filas) {
    const referencia = { id, version, marca, entidad };
    if (retirada) {
      cambios.push({ marca, cambio: { ...referencia, accion: 'delete', datos: null } });
      continue;
    }
    const copia = porId.get(id);
    if (!copia) throw cambioConcurrente();
    try {
      const datos = jsonObjetoSchema.parse(proyectar(copia, grupos.get(id) ?? []));
      cambios.push({ marca, cambio: { ...referencia, accion: 'upsert', datos } });
    } catch (error) {
      if (!(error instanceof ZodError)) throw error;
      // Las rutas de los campos bastan para identificar el problema sin incluir sus valores.
      const campos = error.issues.map(({ code, path }) => ({ code, path }));
      logger.error(
        `La copia de ${entidad} ${id} no coincide con el esquema: ${JSON.stringify(campos)}`,
      );
      // La fila conserva su lugar para que el cursor siempre avance hasta la siguiente.
      cambios.push({ marca, cambio: null, id });
    }
  }
  return cambios;
}
