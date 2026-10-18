import { Injectable } from '@nestjs/common';
import {
  impuestosListaRespuestaSchema,
  impuestoSchema,
  unidadesListaRespuestaSchema,
  type CatalogoConsulta,
  type Impuesto,
  type ImpuestoCrearEntrada,
  type UnidadMedida,
} from 'shared';
import { ProblemException } from '../common/problem-details.filter.js';
import { TenantContext } from '../common/tenant-context.js';
import { DerechosService } from '../planes/derechos.service.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';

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
    await this.comprobarCapacidad();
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
}
