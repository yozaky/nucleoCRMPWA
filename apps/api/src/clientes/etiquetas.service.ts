import { Injectable } from '@nestjs/common';
import {
  crearId,
  etiquetaActualizarEntradaSchema,
  etiquetasListaRespuestaSchema,
  type EtiquetaCrearEntrada,
  type EtiquetaActualizarEntrada,
  type EtiquetasConsulta,
} from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { EtiquetaReglasService } from './etiqueta-reglas.service.js';
import { datosEtiqueta, type FilaEtiquetaPublica } from './etiqueta-respuesta.js';

@Injectable()
export class EtiquetasService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly reglas: EtiquetaReglasService,
    private readonly bitacora: BitacoraService,
  ) {}

  async listar(consulta: EtiquetasConsulta) {
    await this.reglas.autorizarConsulta();
    const { empresa_id } = this.tenant.sesion;
    const cursor = consulta.cursor ?? null;
    const q = consulta.q ?? '';
    const filas = await this.tenant.db.$queryRaw<FilaEtiquetaPublica[]>`
      SELECT id,empresa_id,creado_en,actualizado_en,eliminado_en,creado_por,actualizado_por,version,nombre,color
      FROM etiqueta WHERE empresa_id=${empresa_id}::uuid AND eliminado_en IS NULL
        AND (${cursor}::uuid IS NULL OR id>${cursor}::uuid)
        AND (${q}::text='' OR strpos(public.f_unaccent(lower(nombre)),public.f_unaccent(lower(${q}::text)))>0)
      ORDER BY id ASC LIMIT ${consulta.limit + 1}`;
    const datos = filas.slice(0, consulta.limit).map(datosEtiqueta);
    return etiquetasListaRespuestaSchema.parse({
      datos,
      siguiente_cursor: filas.length > consulta.limit ? (datos.at(-1)?.id ?? null) : null,
    });
  }

  async consultar(id: string) {
    await this.reglas.autorizarConsulta();
    return datosEtiqueta(await this.reglas.buscarVigente(id));
  }

  async crear(entrada: EtiquetaCrearEntrada, auditoria: DatosAuditoria) {
    await this.reglas.autorizarCatalogo();
    const fila = await this.reglas.crear(crearId(), entrada);
    await this.bitacora.registrar(
      { accion: 'crear', entidad_tipo: 'etiqueta', entidad_id: fila.id },
      auditoria,
    );
    return datosEtiqueta(fila);
  }

  private async paraEscribir(id: string, version: number) {
    await this.reglas.autorizarCatalogo();
    const fila = await this.reglas.bloquearVigente(id);
    if (fila.version !== version)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'La etiqueta cambió. Actualiza la lista antes de guardar.',
      );
    return fila;
  }

  async actualizar(id: string, entrada: EtiquetaActualizarEntrada) {
    const { version, nombre, color } = etiquetaActualizarEntradaSchema.parse(entrada);
    const fila = await this.paraEscribir(id, version);
    return datosEtiqueta(
      await this.reglas.actualizar(fila, {
        ...(nombre !== undefined ? { nombre } : {}),
        ...(color !== undefined ? { color } : {}),
      }),
    );
  }

  async eliminar(id: string, version: number) {
    const fila = await this.paraEscribir(id, version);
    return datosEtiqueta(await this.reglas.retirar(fila));
  }
}
