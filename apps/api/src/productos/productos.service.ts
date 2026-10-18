import { Injectable, NotFoundException } from '@nestjs/common';
import {
  productoRespuestaSchema,
  productosListaRespuestaSchema,
  type ProductosConsulta,
} from 'shared';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { CatalogosService } from '../catalogos/catalogos.service.js';
import { TenantContext } from '../common/tenant-context.js';
import { Prisma, type Producto as FilaProducto } from '../generated/prisma/client.js';

function columnas(costos: boolean) {
  // No se recuperan costos del servidor de datos si el permiso vigente no los concede.
  return Prisma.sql`id,empresa_id,creado_en,actualizado_en,eliminado_en,creado_por,
    actualizado_por,version,tipo,sku,codigo_barras,nombre,descripcion,categoria_id,
    unidad_id,impuesto_id,precio_venta,precio_incluye_iva,
    CASE WHEN ${costos}::boolean THEN costo ELSE NULL END AS costo,
    controla_inventario,stock_minimo,clave_prod_serv_sat,imagen_archivo_id,activo`;
}

function representar(fila: FilaProducto, costos: boolean) {
  const { costo, ...datos } = fila;
  return productoRespuestaSchema.parse({
    ...datos,
    ...(costos ? { costo: costo?.toFixed(2) ?? null } : {}),
    precio_venta: fila.precio_venta.toFixed(2),
    stock_minimo: fila.stock_minimo?.toFixed(3) ?? null,
    creado_en: fila.creado_en.toISOString(),
    actualizado_en: fila.actualizado_en.toISOString(),
    eliminado_en: fila.eliminado_en?.toISOString() ?? null,
  });
}

@Injectable()
export class ProductosService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly catalogos: CatalogosService,
    private readonly autorizacion: AutorizacionService,
  ) {}

  private async puedeVerCostos(): Promise<boolean> {
    const perfil = await this.autorizacion.perfil();
    return perfil.permisos.some((permiso) => permiso.clave === 'costos.ver');
  }

  async listar(consulta: ProductosConsulta) {
    await this.catalogos.comprobarCapacidad();
    const costos = await this.puedeVerCostos();
    const empresa = this.tenant.sesion.empresa_id;
    const cursor = consulta.cursor ?? null;
    const q = consulta.q ?? '';
    const categoria = consulta.categoria_id ?? null;
    const tipo = consulta.tipo ?? null;
    const activo = consulta.activo === undefined ? null : consulta.activo === 'true';
    const filas = await this.tenant.db.$queryRaw<FilaProducto[]>`
      SELECT ${columnas(costos)} FROM producto
      WHERE empresa_id=${empresa}::uuid AND eliminado_en IS NULL
        AND (${cursor}::uuid IS NULL OR id > ${cursor}::uuid)
        AND (${categoria}::uuid IS NULL OR categoria_id=${categoria}::uuid)
        AND (${tipo}::text IS NULL OR tipo=${tipo}::text)
        AND (${activo}::boolean IS NULL OR activo=${activo}::boolean)
        AND (${q}::text='' OR
          strpos(public.f_unaccent(lower(concat_ws(' ',nombre,sku,codigo_barras))),
            public.f_unaccent(lower(${q}::text))) > 0 OR
          public.similarity(public.f_unaccent(lower(nombre)),public.f_unaccent(lower(${q}::text))) >= 0.3)
      ORDER BY id ASC LIMIT ${consulta.limit + 1}`;
    const datos = filas.slice(0, consulta.limit).map((fila) => representar(fila, costos));
    return productosListaRespuestaSchema.parse({
      datos,
      siguiente_cursor: filas.length > consulta.limit ? (datos.at(-1)?.id ?? null) : null,
    });
  }

  async consultar(id: string) {
    await this.catalogos.comprobarCapacidad();
    const costos = await this.puedeVerCostos();
    const empresa = this.tenant.sesion.empresa_id;
    const [fila] = await this.tenant.db.$queryRaw<FilaProducto[]>`
      SELECT ${columnas(costos)} FROM producto
      WHERE empresa_id=${empresa}::uuid AND id=${id}::uuid AND eliminado_en IS NULL`;
    if (!fila) throw new NotFoundException();
    return representar(fila, costos);
  }
}
