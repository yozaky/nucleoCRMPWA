import { Injectable, NotFoundException } from '@nestjs/common';
import {
  existenciasListaSchema,
  movimientosListaSchema,
  movimientoKardexSchema,
  type ExistenciasConsulta,
  type MovimientosConsulta,
} from 'shared';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { TenantContext } from '../common/tenant-context.js';
import { InventarioAccesoService } from './inventario-acceso.service.js';
type Existencia = ReturnType<typeof existenciasListaSchema.parse>['datos'][number];
type Movimiento = ReturnType<typeof movimientosListaSchema.parse>['datos'][number];
type FilaMovimiento = Omit<Movimiento, 'creado_en' | 'actualizado_en' | 'ocurrio_en'> & {
  creado_en: Date;
  actualizado_en: Date;
  ocurrio_en: Date;
};
function representarMovimiento({ costo_unitario, ...f }: FilaMovimiento, costos: boolean) {
  return {
    ...f,
    creado_en: f.creado_en.toISOString(),
    actualizado_en: f.actualizado_en.toISOString(),
    ocurrio_en: f.ocurrio_en.toISOString(),
    ...(costos ? { costo_unitario } : {}),
  };
}
@Injectable()
export class InventarioConsultaService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly acceso: InventarioAccesoService,
    private readonly autorizacion: AutorizacionService,
  ) {}
  async movimiento(id: string) {
    await this.acceso.consultar();
    const empresa = this.tenant.sesion.empresa_id,
      costos = (await this.autorizacion.perfil()).permisos.some((p) => p.clave === 'costos.ver');
    const filas = await this.tenant.db.$queryRaw<FilaMovimiento[]>`
      SELECT m.id,m.empresa_id,m.creado_en,m.actualizado_en,m.creado_por,m.actualizado_por,m.version,
        m.almacen_id,m.producto_id,m.tipo,m.cantidad::text,
        CASE WHEN ${costos}::boolean THEN m.costo_unitario::text ELSE NULL END costo_unitario,
        m.motivo,m.ref_tipo,m.ref_id,m.ref_partida_id,m.revierte_a,m.ocurrio_en,
        (SELECT sum(h.cantidad)::numeric(14,3)::text FROM movimiento_inventario h
          WHERE h.empresa_id=m.empresa_id AND h.almacen_id=m.almacen_id AND h.producto_id=m.producto_id AND h.id<=m.id) existencia_resultante
      FROM movimiento_inventario m WHERE m.empresa_id=${empresa}::uuid AND m.id=${id}::uuid`;
    const fila = filas[0];
    if (!fila) throw new NotFoundException();
    return movimientoKardexSchema.parse(representarMovimiento(fila, costos));
  }
  async movimientos(q: MovimientosConsulta) {
    await this.acceso.consultar();
    await this.acceso.almacen(q.almacen_id);
    const empresa = this.tenant.sesion.empresa_id,
      producto = q.producto_id ?? null,
      cursor = q.cursor ?? null,
      desde = q.desde ? new Date(q.desde) : null,
      hasta = q.hasta ? new Date(q.hasta) : null,
      busqueda = q.q ?? '',
      costos = (await this.autorizacion.perfil()).permisos.some((p) => p.clave === 'costos.ver');
    const filas = await this.tenant.db.$queryRaw<FilaMovimiento[]>`
      WITH libro AS (
        SELECT m.*,sum(cantidad) OVER(PARTITION BY empresa_id,almacen_id,producto_id ORDER BY id ROWS UNBOUNDED PRECEDING) existencia_resultante
        FROM movimiento_inventario m WHERE empresa_id=${empresa}::uuid AND almacen_id=${q.almacen_id}::uuid
          AND (${producto}::uuid IS NULL OR producto_id=${producto}::uuid)
      )
      SELECT id,empresa_id,creado_en,actualizado_en,creado_por,actualizado_por,version,almacen_id,producto_id,tipo,
        cantidad::text,CASE WHEN ${costos}::boolean THEN costo_unitario::text ELSE NULL END costo_unitario,
        motivo,ref_tipo,ref_id,ref_partida_id,revierte_a,ocurrio_en,existencia_resultante::numeric(14,3)::text
      FROM libro WHERE (${cursor}::uuid IS NULL OR id>${cursor}::uuid)
        AND (${desde}::timestamptz IS NULL OR ocurrio_en>=${desde}) AND (${hasta}::timestamptz IS NULL OR ocurrio_en<=${hasta})
        AND (${busqueda}::text='' OR strpos(public.f_unaccent(lower(COALESCE(motivo,''))),public.f_unaccent(lower(${busqueda}::text)))>0)
      ORDER BY id LIMIT ${q.limit + 1}`;
    const datos = filas.slice(0, q.limit).map((f) => representarMovimiento(f, costos));
    return movimientosListaSchema.parse({
      datos,
      siguiente_cursor: filas.length > q.limit ? datos.at(-1)?.id : null,
    });
  }
  async existencias(q: ExistenciasConsulta, soloAlertas = false) {
    await this.acceso.consultar();
    await this.acceso.almacen(q.almacen_id);
    const empresa = this.tenant.sesion.empresa_id,
      cursor = q.cursor ?? null,
      producto = q.producto_id ?? null,
      busqueda = q.q ?? '';
    const filas = await this.tenant.db.$queryRaw<Existencia[]>`
   SELECT p.empresa_id::text,${q.almacen_id}::uuid::text almacen_id,p.id::text producto_id,p.nombre producto_nombre,p.sku,
     COALESCE(e.cantidad,0.000)::numeric(14,3)::text cantidad,p.stock_minimo::text,
     COALESCE(COALESCE(e.cantidad,0)<p.stock_minimo,false) bajo_minimo,COALESCE(e.cantidad,0)<0 negativa
   FROM producto p LEFT JOIN existencia e ON e.empresa_id=p.empresa_id AND e.producto_id=p.id AND e.almacen_id=${q.almacen_id}::uuid
   WHERE p.empresa_id=${empresa}::uuid AND p.activo AND p.eliminado_en IS NULL AND p.controla_inventario
     AND (${cursor}::uuid IS NULL OR p.id>${cursor}::uuid) AND (${producto}::uuid IS NULL OR p.id=${producto}::uuid)
     AND (${busqueda}::text='' OR strpos(public.f_unaccent(lower(concat_ws(' ',p.nombre,p.sku))),public.f_unaccent(lower(${busqueda}::text)))>0)
     AND (NOT ${soloAlertas}::boolean OR COALESCE(e.cantidad,0)<0 OR COALESCE(e.cantidad,0)<p.stock_minimo)
   ORDER BY p.id LIMIT ${q.limit + 1}`;
    const datos = filas.slice(0, q.limit);
    return existenciasListaSchema.parse({
      datos,
      siguiente_cursor: filas.length > q.limit ? datos.at(-1)?.producto_id : null,
    });
  }
}
