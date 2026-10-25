import { Injectable } from '@nestjs/common';
import { existenciasListaSchema, type ExistenciasConsulta } from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { InventarioAccesoService } from './inventario-acceso.service.js';
type Existencia = ReturnType<typeof existenciasListaSchema.parse>['datos'][number];
@Injectable()
export class InventarioConsultaService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly acceso: InventarioAccesoService,
  ) {}
  async existencias(q: ExistenciasConsulta, soloAlertas = false) {
    await this.acceso.consultar();
    await this.acceso.almacen(q.almacen_id);
    const empresa = this.tenant.sesion.empresa_id,
      cursor = q.cursor ?? null,
      producto = q.producto_id ?? null,
      busqueda = q.q ?? '';
    const filas = await this.tenant.db.$queryRaw<Existencia[]>`
   SELECT p.empresa_id::text,${q.almacen_id}::text almacen_id,p.id::text producto_id,p.nombre producto_nombre,p.sku,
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
