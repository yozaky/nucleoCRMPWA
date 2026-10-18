import { Injectable } from '@nestjs/common';
import {
  almacenSchema,
  categoriaProductoSchema,
  existenciaSchema,
  productoRespuestaSchema,
  jsonObjetoSchema,
} from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import {
  Prisma,
  type Almacen,
  type CategoriaProducto,
  type Existencia,
  type Producto,
} from '../generated/prisma/client.js';
import type { ConsultaLector, FilaSync } from './lectores-sync.js';

const comunes = Prisma.sql`id,empresa_id,creado_en,actualizado_en,eliminado_en,creado_por,actualizado_por,version`;
const tablas = {
  categoria_producto: Prisma.sql`categoria_producto`,
  almacen: Prisma.sql`almacen`,
  producto: Prisma.sql`producto`,
  existencia: Prisma.sql`existencia`,
};
type Tabla = keyof typeof tablas;
interface FilaComun {
  id: string;
  version: number;
  marca: string;
  creado_en: Date;
  actualizado_en: Date;
  eliminado_en: Date | null;
}

function fechas<T extends FilaComun>(fila: T) {
  const datos = { ...fila };
  Reflect.deleteProperty(datos, 'marca');
  return {
    ...datos,
    creado_en: fila.creado_en.toISOString(),
    actualizado_en: fila.actualizado_en.toISOString(),
    eliminado_en: fila.eliminado_en?.toISOString() ?? null,
  };
}

@Injectable()
export class CatalogoSyncService {
  constructor(private readonly tenant: TenantContext) {}

  private pagina<T extends FilaComun>(
    tabla: Tabla,
    columnas: Prisma.Sql,
    consulta: ConsultaLector,
  ) {
    // Identificadores de una lista cerrada; los valores y los límites son parámetros.
    return this.tenant.db.$queryRaw<T[]>`
      SELECT ${columnas}, to_char(actualizado_en AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') marca
      FROM ${tablas[tabla]} WHERE empresa_id=${this.tenant.sesion.empresa_id}::uuid
        AND actualizado_en <= ${consulta.hasta}::timestamptz
        AND (${consulta.desde}::timestamptz IS NULL OR actualizado_en >= ${consulta.desde}::timestamptz)
        AND (${consulta.marca}::timestamptz IS NULL OR (actualizado_en,id) > (${consulta.marca}::timestamptz,${consulta.id}::uuid))
        AND (${consulta.bootstrap}::boolean=false OR eliminado_en IS NULL)
      ORDER BY actualizado_en,id LIMIT ${consulta.limit}`;
  }

  private cambios<T extends FilaComun>(
    entidad: Tabla,
    filas: T[],
    representar: (fila: T) => unknown,
  ): FilaSync[] {
    return filas.map((fila) => ({
      marca: fila.marca,
      cambio: {
        entidad,
        id: fila.id,
        version: fila.version,
        ...(fila.eliminado_en
          ? { accion: 'delete' as const, datos: null }
          : { accion: 'upsert' as const, datos: jsonObjetoSchema.parse(representar(fila)) }),
      },
    }));
  }

  async categorias(consulta: ConsultaLector) {
    const filas = await this.pagina<CategoriaProducto & { marca: string }>(
      'categoria_producto',
      Prisma.sql`${comunes},padre_id,nombre`,
      consulta,
    );
    return this.cambios('categoria_producto', filas, (fila) =>
      categoriaProductoSchema.parse(fechas(fila)),
    );
  }
  async almacenes(consulta: ConsultaLector) {
    const filas = await this.pagina<Almacen & { marca: string }>(
      'almacen',
      Prisma.sql`${comunes},nombre,es_principal,activo`,
      consulta,
    );
    return this.cambios('almacen', filas, (fila) => almacenSchema.parse(fechas(fila)));
  }
  async productos(consulta: ConsultaLector, costos: boolean) {
    type FilaProducto = Omit<Producto, 'costo'> & { costo?: Producto['costo']; marca: string };
    const columnas = Prisma.sql`${comunes},tipo,sku,codigo_barras,nombre,descripcion,categoria_id,unidad_id,impuesto_id,
      precio_venta,precio_incluye_iva,controla_inventario,stock_minimo,clave_prod_serv_sat,imagen_archivo_id,activo
      ${costos ? Prisma.sql`,costo` : Prisma.empty}`;
    const filas = await this.pagina<FilaProducto>('producto', columnas, consulta);
    return this.cambios('producto', filas, (fila) => {
      const { costo, ...datos } = fechas(fila);
      return productoRespuestaSchema.parse({
        ...datos,
        ...(costos ? { costo: costo?.toFixed(2) ?? null } : {}),
        precio_venta: fila.precio_venta.toFixed(2),
        stock_minimo: fila.stock_minimo?.toFixed(3) ?? null,
      });
    });
  }
  async existencias(consulta: ConsultaLector) {
    const filas = await this.pagina<Existencia & { marca: string }>(
      'existencia',
      Prisma.sql`${comunes},almacen_id,producto_id,cantidad`,
      consulta,
    );
    return this.cambios('existencia', filas, (fila) =>
      existenciaSchema.parse({ ...fechas(fila), cantidad: fila.cantidad.toFixed(3) }),
    );
  }
}
