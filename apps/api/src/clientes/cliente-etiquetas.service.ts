import { Injectable, NotFoundException } from '@nestjs/common';
import {
  crearId,
  clienteEtiquetaAsignarEntradaSchema,
  clienteEtiquetasListaRespuestaSchema,
  type ClienteEtiquetaAsignarEntrada,
  type ClienteEtiquetasConsulta,
} from 'shared';
import type { ClienteEtiqueta } from '../generated/prisma/client.js';
import { TenantContext } from '../common/tenant-context.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { ClienteRelacionesService } from './cliente-relaciones.service.js';
import { EtiquetaReglasService } from './etiqueta-reglas.service.js';
import { datosClienteEtiqueta, seleccionClienteEtiqueta } from './cliente-etiqueta-respuesta.js';

@Injectable()
export class ClienteEtiquetasService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly relaciones: ClienteRelacionesService,
    private readonly etiquetas: EtiquetaReglasService,
    private readonly bitacora: BitacoraService,
  ) {}

  async listar(cliente_id: string, consulta: ClienteEtiquetasConsulta) {
    await this.relaciones.autorizarConsulta(cliente_id);
    const { empresa_id } = this.tenant.sesion;
    const cursor = consulta.cursor ?? null;
    const q = consulta.q ?? '';
    const retiradas = consulta.estado === 'retirada';
    const filas = await this.tenant.db.$queryRaw<ClienteEtiqueta[]>`
      SELECT ce.id,ce.empresa_id,ce.creado_en,ce.actualizado_en,ce.eliminado_en,
        ce.creado_por,ce.actualizado_por,ce.version,ce.cliente_id,ce.etiqueta_id
      FROM cliente_etiqueta ce JOIN etiqueta e ON e.empresa_id=ce.empresa_id AND e.id=ce.etiqueta_id
      WHERE ce.empresa_id=${empresa_id}::uuid AND ce.cliente_id=${cliente_id}::uuid
        AND e.eliminado_en IS NULL
        AND ((${retiradas}::boolean AND ce.eliminado_en IS NOT NULL)
          OR (NOT ${retiradas}::boolean AND ce.eliminado_en IS NULL))
        AND (${cursor}::uuid IS NULL OR ce.id>${cursor}::uuid)
        AND (${q}::text='' OR strpos(public.f_unaccent(lower(e.nombre)),public.f_unaccent(lower(${q}::text)))>0)
      ORDER BY ce.id ASC LIMIT ${consulta.limit + 1}`;
    const datos = filas.slice(0, consulta.limit).map(datosClienteEtiqueta);
    return clienteEtiquetasListaRespuestaSchema.parse({
      datos,
      siguiente_cursor: filas.length > consulta.limit ? (datos.at(-1)?.id ?? null) : null,
    });
  }
  private async recuperar(cliente_id: string, id: string) {
    const fila = await this.tenant.db.clienteEtiqueta.findFirst({
      where: { empresa_id: this.tenant.sesion.empresa_id, cliente_id, id },
      select: seleccionClienteEtiqueta,
    });
    if (!fila) throw new NotFoundException();
    return fila;
  }
  async consultar(cliente_id: string, id: string) {
    await this.relaciones.autorizarConsulta(cliente_id);
    const fila = await this.recuperar(cliente_id, id);
    // El detalle permite conocer la versión retirada para una reactivación explícita.
    await this.etiquetas.buscarVigente(fila.etiqueta_id);
    return datosClienteEtiqueta(fila);
  }
  private conflicto(): never {
    throw new ProblemException(
      409,
      'VERSION_CONFLICT',
      'Las etiquetas de este cliente cambiaron. Actualiza la lista antes de guardar.',
    );
  }
  async asignar(
    cliente_id: string,
    entrada: ClienteEtiquetaAsignarEntrada,
    auditoria: DatosAuditoria,
  ) {
    const datos = clienteEtiquetaAsignarEntradaSchema.parse(entrada);
    await this.relaciones.autorizarEscritura(cliente_id);
    // Orden común: usuario -> cupos -> cliente -> etiqueta -> asociación.
    await this.etiquetas.bloquearVigente(datos.etiqueta_id);
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const existente = await this.tenant.db.clienteEtiqueta.findUnique({
      where: {
        empresa_id_cliente_id_etiqueta_id: {
          empresa_id,
          cliente_id,
          etiqueta_id: datos.etiqueta_id,
        },
      },
      select: seleccionClienteEtiqueta,
    });
    if (existente) {
      if (datos.version !== null && datos.version !== existente.version) this.conflicto();
      if (!existente.eliminado_en) return datosClienteEtiqueta(existente);
      // Repetir un alta antigua nunca revierte una baja posterior.
      if (datos.version === null) this.conflicto();
      const fila = await this.tenant.db.clienteEtiqueta.update({
        where: {
          empresa_id_id: { empresa_id, id: existente.id },
          cliente_id,
          version: existente.version,
        },
        data: { eliminado_en: null, actualizado_por: membresia_id },
        select: seleccionClienteEtiqueta,
      });
      await this.bitacora.registrar(
        { accion: 'actualizar', entidad_tipo: 'cliente_etiqueta', entidad_id: fila.id },
        auditoria,
      );
      return datosClienteEtiqueta(fila);
    }
    if (datos.version !== null) this.conflicto();
    const fila = await this.tenant.db.clienteEtiqueta.create({
      data: {
        id: crearId(),
        empresa_id,
        cliente_id,
        etiqueta_id: datos.etiqueta_id,
        creado_por: membresia_id,
        actualizado_por: membresia_id,
      },
      select: seleccionClienteEtiqueta,
    });
    await this.bitacora.registrar(
      { accion: 'crear', entidad_tipo: 'cliente_etiqueta', entidad_id: fila.id },
      auditoria,
    );
    return datosClienteEtiqueta(fila);
  }
  async eliminar(cliente_id: string, id: string, version: number) {
    await this.relaciones.autorizarEscritura(cliente_id);
    const fila = await this.recuperar(cliente_id, id);
    if (fila.eliminado_en) throw new NotFoundException();
    if (fila.version !== version) this.conflicto();
    // Puede retirarse un vínculo conocido aunque su etiqueta ya esté retirada.
    return datosClienteEtiqueta(
      await this.tenant.db.clienteEtiqueta.update({
        where: {
          empresa_id_id: { empresa_id: fila.empresa_id, id },
          cliente_id,
          version: fila.version,
        },
        data: { eliminado_en: new Date(), actualizado_por: this.tenant.sesion.membresia_id },
        select: seleccionClienteEtiqueta,
      }),
    );
  }
}
