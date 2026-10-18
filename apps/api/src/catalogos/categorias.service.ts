import { Injectable, NotFoundException } from '@nestjs/common';
import {
  categoriaProductoSchema,
  categoriasListaRespuestaSchema,
  type CatalogoConsulta,
  type CategoriaProductoActualizarEntrada,
  type CategoriaProductoCrearEntrada,
} from 'shared';
import type { CategoriaProducto as FilaCategoria } from '../generated/prisma/client.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { TenantContext } from '../common/tenant-context.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { CatalogosService } from './catalogos.service.js';

function representar(fila: FilaCategoria) {
  return categoriaProductoSchema.parse({
    ...fila,
    creado_en: fila.creado_en.toISOString(),
    actualizado_en: fila.actualizado_en.toISOString(),
    eliminado_en: fila.eliminado_en?.toISOString() ?? null,
  });
}

@Injectable()
export class CategoriasService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly catalogos: CatalogosService,
    private readonly bitacora: BitacoraService,
  ) {}

  async listar(consulta: CatalogoConsulta) {
    await this.catalogos.comprobarCapacidad();
    const empresa = this.tenant.sesion.empresa_id;
    const cursor = consulta.cursor ?? null;
    const q = consulta.q ?? '';
    const filas = await this.tenant.db.$queryRaw<FilaCategoria[]>`
      SELECT * FROM categoria_producto
      WHERE empresa_id=${empresa}::uuid AND eliminado_en IS NULL
        AND (${cursor}::uuid IS NULL OR id > ${cursor}::uuid)
        AND (${q}::text='' OR
          strpos(public.f_unaccent(lower(nombre)),public.f_unaccent(lower(${q}::text))) > 0 OR
          public.similarity(public.f_unaccent(lower(nombre)),public.f_unaccent(lower(${q}::text))) >= 0.3)
      ORDER BY id ASC LIMIT ${consulta.limit + 1}`;
    const datos = filas.slice(0, consulta.limit).map(representar);
    return categoriasListaRespuestaSchema.parse({
      datos,
      siguiente_cursor: filas.length > consulta.limit ? (datos.at(-1)?.id ?? null) : null,
    });
  }

  async consultar(id: string) {
    await this.catalogos.comprobarCapacidad();
    return representar(await this.buscar(id));
  }

  private async buscar(id: string) {
    const fila = await this.tenant.db.categoriaProducto.findFirst({
      where: { empresa_id: this.tenant.sesion.empresa_id, id, eliminado_en: null },
    });
    if (!fila) throw new NotFoundException();
    return fila;
  }

  private async bloquear(): Promise<void> {
    await this.catalogos.comprobarCapacidad();
    // Serializa toda la jerarquía antes de leerla; bloquear solo dos filas no evita ciclos largos.
    const bloqueo = `nucleo:categorias:${this.tenant.sesion.empresa_id}`;
    await this.tenant.db
      .$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${bloqueo}::text, 0))::text`;
  }

  private async comprobarPadre(padre: string | null | undefined, id?: string): Promise<void> {
    if (!padre) return;
    await this.buscar(padre);
    if (!id) return;
    const empresa = this.tenant.sesion.empresa_id;
    // UNION deduplica id/padre y termina incluso si existen datos antiguos con un ciclo.
    const [resultado] = await this.tenant.db.$queryRaw<{ ciclo: boolean }[]>`
      WITH RECURSIVE ancestros AS (
        SELECT id,padre_id FROM categoria_producto
        WHERE empresa_id=${empresa}::uuid AND id=${padre}::uuid
        UNION
        SELECT c.id,c.padre_id FROM categoria_producto c
        JOIN ancestros a ON c.id=a.padre_id
        WHERE c.empresa_id=${empresa}::uuid
      ) SELECT EXISTS(SELECT 1 FROM ancestros WHERE id=${id}::uuid) AS ciclo`;
    if (resultado?.ciclo)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'La categoría superior no puede ser ella misma ni una de sus descendientes.',
      );
  }

  private comprobarVersion(actual: number, conocida: number): void {
    if (actual !== conocida)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'La categoría cambió. Actualiza la lista antes de guardar.',
      );
  }

  async crear(entrada: CategoriaProductoCrearEntrada, auditoria: DatosAuditoria) {
    await this.bloquear();
    await this.comprobarPadre(entrada.padre_id);
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const categoria = representar(
      await this.tenant.db.categoriaProducto.create({
        data: {
          empresa_id,
          nombre: entrada.nombre,
          padre_id: entrada.padre_id ?? null,
          creado_por: membresia_id,
          actualizado_por: membresia_id,
        },
      }),
    );
    await this.bitacora.registrar(
      { accion: 'crear', entidad_tipo: 'categoria_producto', entidad_id: categoria.id },
      auditoria,
    );
    return categoria;
  }

  async actualizar(id: string, entrada: CategoriaProductoActualizarEntrada) {
    await this.bloquear();
    const actual = await this.buscar(id);
    this.comprobarVersion(actual.version, entrada.version);
    await this.comprobarPadre(entrada.padre_id, id);
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const cambio = await this.tenant.db.categoriaProducto.updateMany({
      where: { empresa_id, id, version: entrada.version, eliminado_en: null },
      data: {
        ...(entrada.nombre !== undefined ? { nombre: entrada.nombre } : {}),
        ...(entrada.padre_id !== undefined ? { padre_id: entrada.padre_id } : {}),
        actualizado_por: membresia_id,
      },
    });
    this.comprobarVersion(cambio.count, 1);
    return representar(await this.buscar(id));
  }

  async eliminar(id: string, version: number) {
    await this.bloquear();
    const actual = await this.buscar(id);
    this.comprobarVersion(actual.version, version);
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const hijas = await this.tenant.db.categoriaProducto.count({
      where: { empresa_id, padre_id: id, eliminado_en: null },
    });
    const productos = await this.tenant.db.producto.count({
      where: { empresa_id, categoria_id: id, eliminado_en: null },
    });
    if (hijas || productos)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Reasigna o elimina las subcategorías y los productos activos antes de eliminar la categoría.',
      );
    const cambio = await this.tenant.db.categoriaProducto.updateMany({
      where: { empresa_id, id, version, eliminado_en: null },
      data: { eliminado_en: new Date(), actualizado_por: membresia_id },
    });
    this.comprobarVersion(cambio.count, 1);
    return representar(
      await this.tenant.db.categoriaProducto.findUniqueOrThrow({
        where: { empresa_id_id: { empresa_id, id } },
      }),
    );
  }
}
