import { Injectable, NotFoundException } from '@nestjs/common';
import {
  productoRespuestaSchema,
  productoSchema,
  productosListaRespuestaSchema,
  type ProductosConsulta,
  type ProductoCrearEntrada,
  type ProductoActualizarEntrada,
} from 'shared';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { CatalogosService } from '../catalogos/catalogos.service.js';
import { TenantContext } from '../common/tenant-context.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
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

function datosProducto(entrada: ProductoCrearEntrada) {
  return {
    tipo: entrada.tipo,
    sku: entrada.sku ?? null,
    codigo_barras: entrada.codigo_barras ?? null,
    nombre: entrada.nombre,
    descripcion: entrada.descripcion ?? null,
    categoria_id: entrada.categoria_id ?? null,
    unidad_id: entrada.unidad_id,
    impuesto_id: entrada.impuesto_id,
    precio_venta: entrada.precio_venta,
    precio_incluye_iva: entrada.precio_incluye_iva,
    costo: entrada.costo ?? null,
    controla_inventario: entrada.controla_inventario,
    stock_minimo: entrada.stock_minimo ?? null,
    clave_prod_serv_sat: entrada.clave_prod_serv_sat ?? null,
    imagen_archivo_id: entrada.imagen_archivo_id ?? null,
    activo: entrada.activo,
  };
}

@Injectable()
export class ProductosService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly catalogos: CatalogosService,
    private readonly autorizacion: AutorizacionService,
    private readonly bitacora: BitacoraService,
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

  private async bloquear() {
    await this.catalogos.comprobarCapacidad();
    const empresa = this.tenant.sesion.empresa_id;
    // Mismo orden en todas las escrituras; incluye reversas y cambios de categoría.
    for (const clave of [`nucleo:inventario:${empresa}`, `nucleo:categorias:${empresa}`])
      await this.tenant.db
        .$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${clave}::text,0))::text`;
  }

  private async buscar(id: string) {
    const fila = await this.tenant.db.producto.findFirst({
      where: { empresa_id: this.tenant.sesion.empresa_id, id, eliminado_en: null },
    });
    if (!fila) throw new NotFoundException();
    return fila;
  }

  private comprobarVersion(actual: number, conocida: number) {
    if (actual !== conocida)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'El producto cambió. Actualiza el catálogo antes de guardar.',
      );
  }

  private async paraEscribir(id: string, version: number) {
    await this.bloquear();
    const empresa = this.tenant.sesion.empresa_id;
    await this.tenant.db
      .$queryRaw`SELECT id FROM producto WHERE empresa_id=${empresa}::uuid AND id=${id}::uuid AND eliminado_en IS NULL FOR UPDATE`;
    const fila = await this.buscar(id);
    this.comprobarVersion(fila.version, version);
    return fila;
  }

  private async comprobarEntrada(entrada: {
    costo?: string | null | undefined;
    imagen_archivo_id?: string | null | undefined;
  }) {
    if (entrada.costo !== undefined) await this.autorizacion.exigir('costos.ver');
    if (entrada.imagen_archivo_id !== undefined && entrada.imagen_archivo_id !== null)
      throw new ProblemException(
        400,
        'VALIDACION',
        'La imagen debe agregarse desde la carga de imágenes del producto.',
      );
  }

  private async comprobarRelaciones(entrada: ProductoCrearEntrada) {
    const db = this.tenant.db;
    const empresa = this.tenant.sesion.empresa_id;
    if (
      entrada.categoria_id &&
      !(await db.categoriaProducto.findFirst({
        where: { empresa_id: empresa, id: entrada.categoria_id, eliminado_en: null },
        select: { id: true },
      }))
    )
      throw new NotFoundException();
    if (
      !(await db.unidadMedida.findUnique({
        where: { id: entrada.unidad_id },
        select: { id: true },
      }))
    )
      throw new NotFoundException();
    // Los globales son de solo lectura por RLS; FOR KEY SHARE les exige también
    // la política UPDATE y los oculta. La API no puede retirarlos ni modificarlos.
    const global = await db.impuesto.findFirst({
      where: { id: entrada.impuesto_id, empresa_id: null, eliminado_en: null },
      select: { id: true },
    });
    if (global) return;
    // La FK no detecta retiradas propias lógicas: sostener el bloqueo hasta el commit.
    const impuestos = await db.$queryRaw<{ id: string }[]>`
      SELECT id FROM impuesto WHERE id=${entrada.impuesto_id}::uuid
        AND empresa_id=${empresa}::uuid
        AND eliminado_en IS NULL FOR KEY SHARE`;
    if (!impuestos[0]) throw new NotFoundException();
  }

  private async comprobarSinExistencias(id: string) {
    const filas = await this.tenant.db.existencia.count({
      where: { empresa_id: this.tenant.sesion.empresa_id, producto_id: id, cantidad: { not: '0' } },
    });
    if (filas)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'El producto tiene existencias. Déjalo en cero en cada almacén antes de cambiar su tipo o unidad, quitar el control de inventario, desactivarlo o retirarlo.',
      );
  }

  async crear(entrada: ProductoCrearEntrada, auditoria: DatosAuditoria) {
    await this.comprobarEntrada(entrada);
    await this.bloquear();
    await this.comprobarRelaciones(entrada);
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const fila = await this.tenant.db.producto.create({
      data: {
        ...datosProducto(entrada),
        empresa_id,
        creado_por: membresia_id,
        actualizado_por: membresia_id,
      },
    });
    await this.bitacora.registrar(
      { accion: 'crear', entidad_tipo: 'producto', entidad_id: fila.id },
      auditoria,
    );
    return representar(fila, await this.puedeVerCostos());
  }

  async actualizar(id: string, entrada: ProductoActualizarEntrada) {
    await this.comprobarEntrada(entrada);
    const actual = await this.paraEscribir(id, entrada.version);
    const validacion = productoSchema.safeParse({ ...representar(actual, true), ...entrada });
    if (!validacion.success)
      throw new ProblemException(400, 'VALIDACION', 'Revisa los datos finales del producto.');
    const datos = datosProducto(validacion.data);
    await this.comprobarRelaciones(datos);
    if (
      actual.unidad_id !== datos.unidad_id &&
      (await this.tenant.db.movimientoInventario.findFirst({
        where: { empresa_id: this.tenant.sesion.empresa_id, producto_id: id },
        select: { id: true },
      }))
    )
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'El producto tiene movimientos registrados. Conserva su unidad y crea otro producto si necesitas una unidad distinta.',
      );
    if (
      (actual.activo && !datos.activo) ||
      (actual.controla_inventario && !datos.controla_inventario) ||
      actual.tipo !== datos.tipo ||
      actual.unidad_id !== datos.unidad_id
    )
      await this.comprobarSinExistencias(id);
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const cambio = await this.tenant.db.producto.updateMany({
      where: { empresa_id, id, version: entrada.version, eliminado_en: null },
      data: { ...datos, actualizado_por: membresia_id },
    });
    this.comprobarVersion(cambio.count, 1);
    return representar(await this.buscar(id), await this.puedeVerCostos());
  }

  async eliminar(id: string, version: number) {
    await this.paraEscribir(id, version);
    await this.comprobarSinExistencias(id);
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const cambio = await this.tenant.db.producto.updateMany({
      where: { empresa_id, id, version, eliminado_en: null },
      data: { eliminado_en: new Date(), activo: false, actualizado_por: membresia_id },
    });
    this.comprobarVersion(cambio.count, 1);
    const fila = await this.tenant.db.producto.findUniqueOrThrow({
      where: { empresa_id_id: { empresa_id, id } },
    });
    return representar(fila, await this.puedeVerCostos());
  }
}
