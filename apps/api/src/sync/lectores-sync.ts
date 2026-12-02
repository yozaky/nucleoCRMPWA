import { PedidoLecturaSyncService } from './pedido-lectura-sync.service.js';
import { NotaVentaLecturaSyncService } from './nota-venta-lectura-sync.service.js';
import { PagoLecturaSyncService } from './pago-lectura-sync.service.js';
import { Injectable } from '@nestjs/common';
import { impuestoSchema, unidadMedidaSchema } from 'shared';
import type { CambioSync, SyncBootstrapRespuesta } from 'shared';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { TenantContext } from '../common/tenant-context.js';
import type { Cliente } from '../generated/prisma/client.js';
import { datosClienteSync } from './cliente-sync.service.js';
import { CatalogoSyncService } from './catalogo-sync.service.js';
import { ClienteRelacionesSyncService } from './cliente-relaciones-sync.service.js';
import { CrmLecturaSyncService } from './crm-lectura-sync.service.js';
import { CotizacionLecturaSyncService } from './cotizacion-lectura-sync.service.js';

export interface ContextoLectura {
  perfil: Awaited<ReturnType<AutorizacionService['perfil']>>;
  suscripcion: SyncBootstrapRespuesta['suscripcion'];
}
export interface ConsultaLector {
  desde: string | null;
  hasta: string;
  marca: string | null;
  id: string | null;
  limit: number;
  bootstrap: boolean;
}
export type FilaSync =
  { marca: string; cambio: CambioSync } | { marca: string; cambio: null; id: string };
export interface LectorSync {
  entidad: CambioSync['entidad'];
  disponible(contexto: ContextoLectura): boolean;
  pagina(consulta: ConsultaLector, contexto: ContextoLectura): Promise<FilaSync[]>;
}
const MARCA_CATALOGO = '1970-01-01T00:00:00.000000Z';

/** Registro de lecturas: cada fase añade su dominio, autorización y selección mínima. */
@Injectable()
export class LectoresSync {
  private readonly lectores: LectorSync[] = [];

  constructor(
    private readonly tenant: TenantContext,
    private readonly autorizacion: AutorizacionService,
    catalogoSync: CatalogoSyncService,
    relacionesSync: ClienteRelacionesSyncService,
    crm: CrmLecturaSyncService,
    cotizaciones: CotizacionLecturaSyncService,
    pedidos: PedidoLecturaSyncService,
    notasVenta: NotaVentaLecturaSyncService,
    pagos: PagoLecturaSyncService,
  ) {
    const catalogo = ({ perfil, suscripcion }: ContextoLectura) =>
      suscripcion.capacidades.some((c) => ['crm', 'ventas', 'inventario'].includes(c)) &&
      perfil.permisos.some((p) =>
        ['clientes.ver', 'ventas.ver', 'inventario.ver'].includes(p.clave),
      );
    this.registrar({
      entidad: 'unidad_medida',
      disponible: catalogo,
      pagina: async (consulta) => {
        const filas = await this.tenant.db.unidadMedida.findMany({
          where: consulta.id ? { id: { gt: consulta.id } } : {},
          orderBy: { id: 'asc' },
          take: consulta.limit,
        });
        return filas.map((fila) => ({
          marca: MARCA_CATALOGO,
          cambio: {
            entidad: 'unidad_medida',
            accion: 'upsert',
            id: fila.id,
            version: 1,
            datos: unidadMedidaSchema.parse(fila),
          },
        }));
      },
    });
    this.registrar({
      entidad: 'impuesto',
      disponible: catalogo,
      pagina: async (consulta) => {
        const filas = await this.tenant.db.impuesto.findMany({
          where: {
            OR: [{ empresa_id: null }, { empresa_id: this.tenant.sesion.empresa_id }],
            ...(consulta.bootstrap ? { eliminado_en: null } : {}),
            ...(consulta.id ? { id: { gt: consulta.id } } : {}),
          },
          orderBy: { id: 'asc' },
          take: consulta.limit,
        });
        return filas.map((fila): FilaSync => ({
          marca: MARCA_CATALOGO,
          cambio: fila.eliminado_en
            ? {
                entidad: 'impuesto',
                accion: 'delete',
                id: fila.id,
                version: fila.version,
                datos: null,
              }
            : {
                entidad: 'impuesto',
                accion: 'upsert',
                id: fila.id,
                version: fila.version,
                datos: impuestoSchema.parse({
                  id: fila.id,
                  empresa_id: fila.empresa_id,
                  clave: fila.clave,
                  nombre: fila.nombre,
                  tipo: fila.tipo,
                  tasa: fila.tasa?.toFixed(4) ?? null,
                  codigo_sat: fila.codigo_sat,
                }),
              },
        }));
      },
    });
    this.registrar({
      entidad: 'cliente',
      disponible: ({ perfil, suscripcion }) =>
        suscripcion.capacidades.includes('crm') &&
        perfil.permisos.some((p) => p.clave === 'clientes.ver'),
      pagina: (consulta, contexto) => this.clientes(consulta, contexto),
    });
    const inventario = ({ perfil, suscripcion }: ContextoLectura) =>
      suscripcion.capacidades.some((c) => ['crm', 'ventas', 'inventario'].includes(c)) &&
      perfil.permisos.some((p) => p.clave === 'inventario.ver');
    this.registrar({
      entidad: 'categoria_producto',
      disponible: inventario,
      pagina: (consulta) => catalogoSync.categorias(consulta),
    });
    this.registrar({
      entidad: 'almacen',
      disponible: inventario,
      pagina: (consulta) => catalogoSync.almacenes(consulta),
    });
    this.registrar({
      entidad: 'producto',
      disponible: inventario,
      pagina: (consulta, contexto) =>
        catalogoSync.productos(
          consulta,
          contexto.perfil.permisos.some((p) => p.clave === 'costos.ver'),
        ),
    });
    this.registrar({
      entidad: 'existencia',
      disponible: (contexto) =>
        inventario(contexto) && contexto.suscripcion.capacidades.includes('inventario'),
      pagina: (consulta) => catalogoSync.existencias(consulta),
    });
    const relaciones = ({ perfil, suscripcion }: ContextoLectura) =>
      suscripcion.capacidades.includes('crm') &&
      perfil.membresia.rol !== 'caja_almacen' &&
      perfil.permisos.some((p) => p.clave === 'clientes.ver');
    this.registrar({
      entidad: 'contacto',
      disponible: relaciones,
      pagina: (consulta, contexto) => relacionesSync.contactos(consulta, contexto),
    });
    this.registrar({
      entidad: 'direccion',
      disponible: relaciones,
      pagina: (consulta, contexto) => relacionesSync.direcciones(consulta, contexto),
    });
    this.registrar({
      entidad: 'etiqueta',
      disponible: relaciones,
      pagina: (consulta) => relacionesSync.etiquetas(consulta),
    });
    this.registrar({
      entidad: 'cliente_etiqueta',
      disponible: relaciones,
      pagina: (consulta, contexto) => relacionesSync.asociaciones(consulta, contexto),
    });
    this.registrar({ entidad: 'nota', disponible: relaciones, pagina: (q, c) => crm.notas(q, c) });
    this.registrar({
      entidad: 'actividad',
      disponible: relaciones,
      pagina: (q, c) => crm.actividades(q, c),
    });
    const avanzado = (c: ContextoLectura, permiso: string) =>
      relaciones(c) &&
      c.suscripcion.capacidades.includes('crm_avanzado') &&
      c.perfil.permisos.some((p) => p.clave === permiso);
    this.registrar({
      entidad: 'pipeline_etapa',
      disponible: (c) => avanzado(c, 'crm.oportunidades'),
      pagina: (q, c) => crm.etapas(q, c),
    });
    this.registrar({
      entidad: 'oportunidad',
      disponible: (c) => avanzado(c, 'crm.oportunidades'),
      pagina: (q, c) => crm.oportunidades(q, c),
    });
    this.registrar({
      entidad: 'tarea',
      disponible: (c) => avanzado(c, 'crm.tareas'),
      pagina: (q, c) => crm.tareas(q, c),
    });
    this.registrar({
      entidad: 'plantilla_mensaje',
      disponible: (c) => avanzado(c, 'clientes.editar'),
      pagina: (q, c) => crm.plantillas(q, c),
    });
    this.registrar({
      entidad: 'cotizacion',
      disponible: (c) =>
        c.perfil.membresia.rol !== 'caja_almacen' &&
        c.suscripcion.capacidades.includes('ventas') &&
        ['ventas.ver', 'clientes.ver'].every((permiso) =>
          c.perfil.permisos.some((p) => p.clave === permiso),
        ),
      pagina: (q, c) => cotizaciones.pagina(q, c),
    });
    this.registrar({
      entidad: 'pedido',
      disponible: (c) =>
        c.perfil.membresia.rol !== 'caja_almacen' &&
        c.suscripcion.capacidades.includes('ventas') &&
        ['ventas.ver', 'clientes.ver'].every((permiso) =>
          c.perfil.permisos.some((p) => p.clave === permiso),
        ),
      pagina: (q, c) => pedidos.pagina(q, c),
    });
    this.registrar({
      entidad: 'nota_venta',
      disponible: (c) =>
        c.suscripcion.capacidades.includes('ventas') &&
        ['ventas.ver', 'clientes.ver'].every((permiso) =>
          c.perfil.permisos.some((p) => p.clave === permiso),
        ),
      pagina: (q, c) => notasVenta.pagina(q, c),
    });
    this.registrar({
      entidad: 'pago',
      disponible: (c) =>
        c.suscripcion.capacidades.includes('ventas') &&
        ['cobranza.ver', 'clientes.ver'].every((permiso) =>
          c.perfil.permisos.some((p) => p.clave === permiso),
        ),
      pagina: (q, c) => pagos.pagina(q, c),
    });
  }

  registrar(lector: LectorSync): void {
    if (this.lectores.some((actual) => actual.entidad === lector.entidad))
      throw new Error('La entidad ya tiene un lector de sincronización.');
    this.lectores.push(lector);
  }

  disponibles(contexto: ContextoLectura): LectorSync[] {
    return this.lectores.filter((lector) => lector.disponible(contexto));
  }

  /** Una reasignación invalida también checkpoints de vendedores que perdieron la fila. */
  async revisionAlcance(contexto: ContextoLectura): Promise<string | null> {
    if (
      !contexto.perfil.permisos.some(
        (p) =>
          ['clientes.ver', 'crm.oportunidades', 'crm.tareas', 'ventas.ver'].includes(p.clave) &&
          p.alcance === 'propios',
      )
    )
      return null;
    const filas = await this.tenant.db.$queryRaw<Array<{ revision: string }>>`
      SELECT md5(COALESCE((SELECT string_agg(id::text || ':' || (versiones_campos->>'responsable_id'), ',' ORDER BY id) FROM cliente WHERE empresa_id=${this.tenant.sesion.empresa_id}::uuid AND (versiones_campos->>'responsable_id')::integer>1),'') || '|'
       || COALESCE((SELECT string_agg(id::text || ':' || (versiones_campos->>'responsable_id'), ',' ORDER BY id) FROM oportunidad WHERE empresa_id=${this.tenant.sesion.empresa_id}::uuid AND (versiones_campos->>'responsable_id')::integer>1),'') || '|'
       || COALESCE((SELECT string_agg(id::text || ':' || (versiones_campos->>'asignada_a'), ',' ORDER BY id) FROM tarea WHERE empresa_id=${this.tenant.sesion.empresa_id}::uuid AND (versiones_campos->>'asignada_a')::integer>1),'') || '|'
       || COALESCE((SELECT string_agg(id::text || ':' || revision_alcance::text, ',' ORDER BY id) FROM cotizacion WHERE empresa_id=${this.tenant.sesion.empresa_id}::uuid AND revision_alcance>1),'') || '|'
       || COALESCE((SELECT string_agg(id::text || ':' || revision_alcance::text, ',' ORDER BY id) FROM pedido WHERE empresa_id=${this.tenant.sesion.empresa_id}::uuid AND revision_alcance>1),'') || '|'
       || COALESCE((SELECT string_agg(id::text || ':' || revision_alcance::text, ',' ORDER BY id) FROM nota_venta WHERE empresa_id=${this.tenant.sesion.empresa_id}::uuid AND revision_alcance>1),'')) revision`;
    return filas[0]?.revision ?? null;
  }

  private async clientes(consulta: ConsultaLector, contexto: ContextoLectura): Promise<FilaSync[]> {
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const propios =
      contexto.perfil.permisos.find((p) => p.clave === 'clientes.ver')?.alcance === 'propios';
    // Comparar timestamptz en SQL conserva microsegundos; Date de JavaScript los truncaría.
    const filas = await this.tenant.db.$queryRaw<Array<Cliente & { marca: string }>>`
      SELECT c.*, to_char(c.actualizado_en AT TIME ZONE 'UTC',
        'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') marca
      FROM cliente c
      WHERE c.empresa_id=${empresa_id}::uuid
        AND (${propios}::boolean=false OR c.responsable_id=${membresia_id}::uuid)
        AND c.actualizado_en <= ${consulta.hasta}::timestamptz
        AND (${consulta.desde}::timestamptz IS NULL OR c.actualizado_en >= ${consulta.desde}::timestamptz)
        AND (${consulta.marca}::timestamptz IS NULL OR
          (c.actualizado_en,c.id) > (${consulta.marca}::timestamptz,${consulta.id}::uuid))
        AND (${consulta.bootstrap}::boolean=false OR c.eliminado_en IS NULL)
      ORDER BY c.actualizado_en,c.id LIMIT ${consulta.limit}`;
    return filas.map((fila) => {
      if (fila.eliminado_en || fila.bloqueado_en || fila.anonimizado_en)
        return {
          marca: fila.marca,
          cambio: {
            entidad: 'cliente',
            accion: 'delete',
            id: fila.id,
            version: fila.version,
            datos: null,
          },
        };
      return {
        marca: fila.marca,
        cambio: {
          entidad: 'cliente',
          accion: 'upsert',
          id: fila.id,
          version: fila.version,
          datos: this.autorizacion.proyectarCliente(datosClienteSync(fila)),
        },
      };
    });
  }
}
