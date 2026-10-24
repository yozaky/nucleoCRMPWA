import { Injectable } from '@nestjs/common';
import { jsonObjetoSchema, pipelineEtapaSchema, plantillaMensajeSchema } from 'shared';
import {
  Prisma,
  type Nota,
  type Tarea,
  type Oportunidad,
  type Actividad,
  type PipelineEtapa,
  type PlantillaMensaje,
} from '../generated/prisma/client.js';
import { TenantContext } from '../common/tenant-context.js';
import { datosNota } from '../clientes/nota-respuesta.js';
import { datosTarea } from '../crm/tarea-respuesta.js';
import { datosOportunidad } from '../crm/oportunidad-respuesta.js';
import { datosActividad } from '../crm/actividad-respuesta.js';
import type { ConsultaLector, ContextoLectura, FilaSync } from './lectores-sync.js';
const tablas = {
  nota: Prisma.sql`nota`,
  tarea: Prisma.sql`tarea`,
  oportunidad: Prisma.sql`oportunidad`,
  actividad: Prisma.sql`actividad`,
  pipeline_etapa: Prisma.sql`pipeline_etapa`,
  plantilla_mensaje: Prisma.sql`plantilla_mensaje`,
};
type Entidad = keyof typeof tablas;
interface Vigencia {
  id: string;
  version: number;
  marca: string;
  retirada: boolean;
}
function base(f: PipelineEtapa | PlantillaMensaje) {
  return {
    id: f.id,
    empresa_id: f.empresa_id,
    creado_en: f.creado_en.toISOString(),
    actualizado_en: f.actualizado_en.toISOString(),
    eliminado_en: f.eliminado_en?.toISOString() ?? null,
    creado_por: f.creado_por,
    actualizado_por: f.actualizado_por,
    version: f.version,
  };
}
@Injectable()
export class CrmLecturaSyncService {
  constructor(private readonly tenant: TenantContext) {}
  private async pagina<T extends { id: string; version: number }>(
    entidad: Entidad,
    q: ConsultaLector,
    c: ContextoLectura,
  ) {
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const conCliente = !['pipeline_etapa', 'plantilla_mensaje'].includes(entidad);
    const actividad = entidad === 'actividad';
    const propios =
      c.perfil.permisos.find((p) => p.clave === 'clientes.ver')?.alcance === 'propios';
    const op = c.perfil.permisos.find((p) => p.clave === 'crm.oportunidades');
    const tarea = c.perfil.permisos.find((p) => p.clave === 'crm.tareas');
    const ventas = c.perfil.permisos.find((p) => p.clave === 'ventas.ver');
    const marca = conCliente
      ? actividad
        ? Prisma.sql`GREATEST(h.actualizado_en,c.actualizado_en,o.actualizado_en,cv.actualizado_en,pv.actualizado_en,nv.actualizado_en)`
        : Prisma.sql`GREATEST(h.actualizado_en,c.actualizado_en)`
      : Prisma.sql`h.actualizado_en`;
    const padreRetirado = conCliente
      ? Prisma.sql`(h.cliente_id IS NOT NULL AND (c.id IS NULL OR c.eliminado_en IS NOT NULL OR c.bloqueado_en IS NOT NULL OR c.anonimizado_en IS NOT NULL))`
      : Prisma.sql`false`;
    const actividadVisible = Prisma.sql`(h.tipo IN ('llamada','whatsapp','correo','visita')
    OR (h.tipo='cambio_etapa' AND ${!!op && c.suscripcion.capacidades.includes('crm_avanzado')}::boolean AND o.id IS NOT NULL AND o.eliminado_en IS NULL AND o.cliente_id=h.cliente_id AND (NOT ${op?.alcance === 'propios'}::boolean OR o.responsable_id=${membresia_id}::uuid))
    OR (h.tipo='documento' AND ${!!ventas && c.suscripcion.capacidades.includes('ventas')}::boolean AND (NOT ${ventas?.alcance === 'propios'}::boolean OR h.autor_id=${membresia_id}::uuid OR (h.autor_id IS NULL AND ((h.ref_tipo='cotizacion' AND cv.id IS NOT NULL AND cv.cliente_id=h.cliente_id AND cv.eliminado_en IS NULL AND cv.vendedor_id=${membresia_id}::uuid) OR (h.ref_tipo='pedido' AND pv.id IS NOT NULL AND pv.cliente_id=h.cliente_id AND pv.eliminado_en IS NULL AND pv.vendedor_id=${membresia_id}::uuid) OR (h.ref_tipo='nota_venta' AND nv.id IS NOT NULL AND nv.cliente_id=h.cliente_id AND nv.eliminado_en IS NULL AND nv.vendedor_id=${membresia_id}::uuid))))))`;
    const retirada = actividad
      ? Prisma.sql`(${padreRetirado} OR NOT COALESCE(${actividadVisible},false))`
      : Prisma.sql`(h.eliminado_en IS NOT NULL OR ${padreRetirado})`;
    const propiedad =
      entidad === 'oportunidad'
        ? Prisma.sql`(NOT ${op?.alcance === 'propios'}::boolean OR h.responsable_id=${membresia_id}::uuid)`
        : entidad === 'tarea'
          ? Prisma.sql`(NOT ${tarea?.alcance === 'propios'}::boolean OR h.asignada_a=${membresia_id}::uuid)`
          : Prisma.sql`true`;
    return this.tenant.db.$queryRaw<Array<T & Vigencia>>`
   WITH padres AS (SELECT id FROM cliente WHERE empresa_id=${empresa_id}::uuid AND eliminado_en IS NULL AND bloqueado_en IS NULL AND anonimizado_en IS NULL
    AND actualizado_en<=${q.hasta}::timestamptz AND (NOT ${propios}::boolean OR responsable_id=${membresia_id}::uuid)
    ORDER BY actualizado_en,id LIMIT ${c.suscripcion.limites.clientes.maximo}::int),
   filas AS (SELECT h.*,${marca} _sync_orden,${retirada} retirada FROM ${tablas[entidad]} h
    ${conCliente ? Prisma.sql`LEFT JOIN cliente c ON c.empresa_id=h.empresa_id AND c.id=h.cliente_id` : Prisma.empty}
    ${actividad ? Prisma.sql`LEFT JOIN oportunidad o ON h.ref_tipo='oportunidad' AND o.empresa_id=h.empresa_id AND o.id=h.ref_id` : Prisma.empty}
    ${actividad ? Prisma.sql`LEFT JOIN cotizacion cv ON h.ref_tipo='cotizacion' AND cv.empresa_id=h.empresa_id AND cv.id=h.ref_id` : Prisma.empty}
    ${actividad ? Prisma.sql`LEFT JOIN pedido pv ON h.ref_tipo='pedido' AND pv.empresa_id=h.empresa_id AND pv.id=h.ref_id` : Prisma.empty}
    ${actividad ? Prisma.sql`LEFT JOIN nota_venta nv ON h.ref_tipo='nota_venta' AND nv.empresa_id=h.empresa_id AND nv.id=h.ref_id` : Prisma.empty}
    WHERE h.empresa_id=${empresa_id}::uuid AND ${propiedad}
     ${conCliente ? Prisma.sql`AND (h.cliente_id IS NULL OR NOT ${propios}::boolean OR c.responsable_id=${membresia_id}::uuid)` : Prisma.empty}
     AND (NOT ${q.bootstrap}::boolean OR (NOT ${retirada} ${conCliente ? Prisma.sql`AND (h.cliente_id IS NULL OR h.cliente_id IN (SELECT id FROM padres))` : Prisma.empty})))
   SELECT *,to_char(_sync_orden AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') marca FROM filas
   WHERE _sync_orden<=${q.hasta}::timestamptz AND (${q.desde}::timestamptz IS NULL OR _sync_orden>=${q.desde}::timestamptz)
    AND (${q.marca}::timestamptz IS NULL OR (_sync_orden,id)>(${q.marca}::timestamptz,${q.id}::uuid))
   ORDER BY _sync_orden,id LIMIT ${q.limit}`;
  }
  private cambios<T extends Vigencia>(
    entidad: Entidad,
    filas: T[],
    representar: (fila: T) => unknown,
  ): FilaSync[] {
    return filas.map((f) => ({
      marca: f.marca,
      cambio: {
        entidad,
        id: f.id,
        version: f.version,
        marca: f.marca,
        ...(f.retirada
          ? { accion: 'delete' as const, datos: null }
          : { accion: 'upsert' as const, datos: jsonObjetoSchema.parse(representar(f)) }),
      },
    }));
  }
  async notas(q: ConsultaLector, c: ContextoLectura) {
    return this.cambios('nota', await this.pagina<Nota>('nota', q, c), datosNota);
  }
  async tareas(q: ConsultaLector, c: ContextoLectura) {
    return this.cambios('tarea', await this.pagina<Tarea>('tarea', q, c), datosTarea);
  }
  async oportunidades(q: ConsultaLector, c: ContextoLectura) {
    return this.cambios(
      'oportunidad',
      await this.pagina<Oportunidad>('oportunidad', q, c),
      datosOportunidad,
    );
  }
  async actividades(q: ConsultaLector, c: ContextoLectura) {
    return this.cambios(
      'actividad',
      await this.pagina<Actividad>('actividad', q, c),
      datosActividad,
    );
  }
  async etapas(q: ConsultaLector, c: ContextoLectura) {
    return this.cambios(
      'pipeline_etapa',
      await this.pagina<PipelineEtapa>('pipeline_etapa', q, c),
      (f) =>
        pipelineEtapaSchema.parse({
          ...base(f),
          nombre: f.nombre,
          orden: f.orden,
          probabilidad: f.probabilidad,
          tipo: f.tipo,
        }),
    );
  }
  async plantillas(q: ConsultaLector, c: ContextoLectura) {
    return this.cambios(
      'plantilla_mensaje',
      await this.pagina<PlantillaMensaje>('plantilla_mensaje', q, c),
      (f) =>
        plantillaMensajeSchema.parse({
          ...base(f),
          clave: f.clave,
          canal: f.canal,
          texto: f.texto,
          activa: f.activa,
        }),
    );
  }
}
