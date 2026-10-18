import { Injectable, NotFoundException } from '@nestjs/common';
import {
  impuestosListaRespuestaSchema,
  impuestoSchema,
  impuestoCrearSchema,
  impuestoDetalleSchema,
  unidadesListaRespuestaSchema,
  type CatalogoConsulta,
  type Impuesto,
  type ImpuestoCrearEntrada,
  type ImpuestoActualizarEntrada,
  type UnidadMedida,
} from 'shared';
import { ProblemException } from '../common/problem-details.filter.js';
import { TenantContext } from '../common/tenant-context.js';
import { DerechosService } from '../planes/derechos.service.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import type { Impuesto as FilaImpuesto } from '../generated/prisma/client.js';

function representarDetalleImpuesto(fila: FilaImpuesto) {
  return impuestoDetalleSchema.parse({
    ...fila,
    tasa: fila.tasa?.toFixed(4) ?? null,
    creado_en: fila.creado_en.toISOString(),
    actualizado_en: fila.actualizado_en.toISOString(),
    eliminado_en: fila.eliminado_en?.toISOString() ?? null,
  });
}

@Injectable()
export class CatalogosService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly derechos: DerechosService,
    private readonly bitacora: BitacoraService,
  ) {}

  async comprobarCapacidad(): Promise<void> {
    const derechos = await this.derechos.vigentes();
    if (!derechos.capacidades.some((c) => ['crm', 'ventas', 'inventario'].includes(c)))
      throw new ProblemException(
        403,
        'CAPACIDAD_NO_DISPONIBLE',
        'El negocio no tiene un módulo disponible para consultar el catálogo.',
      );
  }

  async unidades(consulta: CatalogoConsulta) {
    await this.comprobarCapacidad();
    const cursor = consulta.cursor ?? null;
    const q = consulta.q ?? '';
    // strpos busca texto literal; % y _ enviados por el usuario nunca se vuelven comodines.
    const filas = await this.tenant.db.$queryRaw<UnidadMedida[]>`
      SELECT id::text,clave_sat,nombre,abreviatura FROM unidad_medida
      WHERE (${cursor}::uuid IS NULL OR id > ${cursor}::uuid)
        AND (${q}::text='' OR
          strpos(public.f_unaccent(lower(concat_ws(' ',nombre,clave_sat,abreviatura))),
                 public.f_unaccent(lower(${q}::text))) > 0 OR
          public.similarity(public.f_unaccent(lower(nombre)),public.f_unaccent(lower(${q}::text))) >= 0.3)
      ORDER BY id ASC LIMIT ${consulta.limit + 1}`;
    const datos = filas.slice(0, consulta.limit);
    return unidadesListaRespuestaSchema.parse({
      datos,
      siguiente_cursor: filas.length > consulta.limit ? (datos.at(-1)?.id ?? null) : null,
    });
  }

  async impuestos(consulta: CatalogoConsulta) {
    await this.comprobarCapacidad();
    const empresa = this.tenant.sesion.empresa_id;
    const cursor = consulta.cursor ?? null;
    const q = consulta.q ?? '';
    const filas = await this.tenant.db.$queryRaw<Impuesto[]>`
      SELECT id::text,empresa_id::text,clave,nombre,tipo,tasa::text,codigo_sat FROM impuesto
      WHERE (empresa_id IS NULL OR empresa_id=${empresa}::uuid)
        AND eliminado_en IS NULL
        AND (${cursor}::uuid IS NULL OR id > ${cursor}::uuid)
        AND (${q}::text='' OR
          strpos(public.f_unaccent(lower(concat_ws(' ',nombre,clave,codigo_sat))),
                 public.f_unaccent(lower(${q}::text))) > 0 OR
          public.similarity(public.f_unaccent(lower(nombre)),public.f_unaccent(lower(${q}::text))) >= 0.3)
      ORDER BY id ASC LIMIT ${consulta.limit + 1}`;
    const datos = filas.slice(0, consulta.limit);
    return impuestosListaRespuestaSchema.parse({
      datos,
      siguiente_cursor: filas.length > consulta.limit ? (datos.at(-1)?.id ?? null) : null,
    });
  }

  async crearImpuesto(entrada: ImpuestoCrearEntrada, auditoria: DatosAuditoria) {
    await this.bloquearImpuestos();
    const { empresa_id: empresa, membresia_id: actor } = this.tenant.sesion;
    // El índice único coordina también altas simultáneas sin abortar la transacción por 23505.
    const [fila] = await this.tenant.db.$queryRaw<Impuesto[]>`
      INSERT INTO impuesto(empresa_id,clave,nombre,tipo,tasa,codigo_sat,creado_por,actualizado_por)
      VALUES(${empresa}::uuid,${entrada.clave},${entrada.nombre},${entrada.tipo},
        ${entrada.tasa}::numeric,${entrada.codigo_sat ?? null},${actor}::uuid,${actor}::uuid)
      ON CONFLICT(empresa_id,clave) DO NOTHING
      RETURNING id::text,empresa_id::text,clave,nombre,tipo,tasa::text,codigo_sat`;
    if (!fila)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'El negocio ya tiene un impuesto propio con esa clave. Consulta el catálogo antes de crear otro.',
      );
    const impuesto = impuestoSchema.parse(fila);
    await this.bitacora.registrar(
      { accion: 'crear', entidad_tipo: 'impuesto', entidad_id: impuesto.id },
      auditoria,
    );
    return impuesto;
  }

  private async bloquearImpuestos(): Promise<void> {
    await this.comprobarCapacidad();
    // Coordina altas y cambios de clave en filas distintas de la misma empresa.
    const bloqueo = `nucleo:impuestos:${this.tenant.sesion.empresa_id}`;
    await this.tenant.db
      .$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${bloqueo}::text,0))::text`;
  }

  async detalleImpuesto(id: string) {
    await this.comprobarCapacidad();
    const empresa_id = this.tenant.sesion.empresa_id;
    const fila = await this.tenant.db.impuesto.findFirst({
      where: { id, eliminado_en: null, OR: [{ empresa_id: null }, { empresa_id }] },
    });
    if (!fila) throw new NotFoundException();
    return representarDetalleImpuesto(fila);
  }

  private async impuestoPropioParaEscribir(id: string, version: number) {
    await this.bloquearImpuestos();
    const empresa = this.tenant.sesion.empresa_id;
    // T4.1d debe leer el impuesto con FOR KEY SHARE al asignarlo a un producto.
    // FOR UPDATE coordina esa asignación con la comprobación de uso antes de retirar.
    await this.tenant.db.$queryRaw`SELECT id FROM impuesto
      WHERE empresa_id=${empresa}::uuid AND id=${id}::uuid AND eliminado_en IS NULL FOR UPDATE`;
    const fila = await this.tenant.db.impuesto.findFirst({
      where: { empresa_id: empresa, id, eliminado_en: null },
    });
    if (!fila) throw new NotFoundException();
    this.comprobarVersionImpuesto(fila.version, version);
    return fila;
  }

  private comprobarVersionImpuesto(actual: number, conocida: number): void {
    if (actual !== conocida)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'El impuesto cambió. Actualiza el catálogo antes de guardar.',
      );
  }

  async actualizarImpuesto(id: string, entrada: ImpuestoActualizarEntrada) {
    const actual = await this.impuestoPropioParaEscribir(id, entrada.version);
    const { version, ...cambios } = entrada;
    const validacion = impuestoCrearSchema.safeParse({
      clave: actual.clave,
      nombre: actual.nombre,
      tipo: actual.tipo,
      tasa: actual.tasa?.toFixed(4) ?? null,
      codigo_sat: actual.codigo_sat,
      ...cambios,
    });
    if (!validacion.success)
      throw new ProblemException(
        400,
        'VALIDACION',
        'Revisa la clave, el tipo y la tasa del impuesto. La tasa de IVA debe corresponder con su clave.',
      );
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const datos = validacion.data;
    const duplicado = await this.tenant.db.impuesto.findFirst({
      where: { empresa_id, clave: datos.clave, id: { not: id } },
      select: { id: true },
    });
    if (duplicado)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'El negocio ya tiene un impuesto propio con esa clave, aunque esté retirado.',
      );
    const cambio = await this.tenant.db.impuesto.updateMany({
      where: { empresa_id, id, version, eliminado_en: null },
      data: { ...datos, codigo_sat: datos.codigo_sat ?? null, actualizado_por: membresia_id },
    });
    this.comprobarVersionImpuesto(cambio.count, 1);
    return this.detalleImpuesto(id);
  }

  async eliminarImpuesto(id: string, version: number) {
    await this.impuestoPropioParaEscribir(id, version);
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const productos = await this.tenant.db.producto.count({
      where: { empresa_id, impuesto_id: id, eliminado_en: null },
    });
    if (productos)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Reasigna o elimina los productos que usan este impuesto antes de retirarlo.',
      );
    const cambio = await this.tenant.db.impuesto.updateMany({
      where: { empresa_id, id, version, eliminado_en: null },
      data: { eliminado_en: new Date(), actualizado_por: membresia_id },
    });
    this.comprobarVersionImpuesto(cambio.count, 1);
    const fila = await this.tenant.db.impuesto.findUniqueOrThrow({ where: { id } });
    return representarDetalleImpuesto(fila);
  }
}
