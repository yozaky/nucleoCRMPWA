import { Injectable, NotFoundException } from '@nestjs/common';
import {
  etiquetaCrearSchema,
  type EtiquetaCrearEntrada,
  type EtiquetaSyncActualizar,
} from 'shared';
import type { Etiqueta } from '../generated/prisma/client.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { ClienteReglasService } from './cliente-reglas.service.js';
import { seleccionEtiquetaPublica } from './etiqueta-respuesta.js';

export type CamposEtiquetaEdicion = {
  [K in keyof EtiquetaSyncActualizar]?: Exclude<EtiquetaSyncActualizar[K], undefined>;
};

@Injectable()
export class EtiquetaReglasService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly autorizacion: AutorizacionService,
    private readonly clientes: ClienteReglasService,
  ) {}

  async autorizarConsulta(): Promise<void> {
    await this.autorizacion.exigir('clientes.ver');
    if (this.tenant.sesion.rol === 'caja_almacen')
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'Tu rol permite consultar nombre, teléfono y saldo del cliente.',
      );
  }

  async autorizarCatalogo(): Promise<void> {
    // El catálogo es compartido; modificarlo afecta también clientes fuera del alcance propio.
    if ((await this.clientes.autorizarEscritura()) !== 'todos')
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'Pide a quien administra el negocio que cambie el catálogo de etiquetas.',
      );
  }

  /** Recuperar solo después de autorizar catálogo o comprobar el cliente de la relación. */
  async buscarVigente(id: string) {
    const fila = await this.tenant.db.etiqueta.findFirst({
      where: { empresa_id: this.tenant.sesion.empresa_id, id, eliminado_en: null },
      select: seleccionEtiquetaPublica,
    });
    if (!fila) throw new NotFoundException();
    return fila;
  }

  async bloquearVigente(id: string) {
    const { empresa_id } = this.tenant.sesion;
    await this.tenant.db.$queryRaw`SELECT id FROM etiqueta
      WHERE empresa_id=${empresa_id}::uuid AND id=${id}::uuid AND eliminado_en IS NULL FOR UPDATE`;
    return this.buscarVigente(id);
  }

  /** Solo después de autorizar catálogo; incluye retiradas para resolver conflictos de sync. */
  async recuperar(id: string) {
    const { empresa_id } = this.tenant.sesion;
    await this.tenant.db.$queryRaw`SELECT id FROM etiqueta
      WHERE empresa_id=${empresa_id}::uuid AND id=${id}::uuid FOR UPDATE`;
    return this.tenant.db.etiqueta.findFirst({ where: { empresa_id, id } });
  }

  private async nombreDisponible(nombre: string, id: string | null = null) {
    // autorizarCatalogo tomó el cupo empresarial; las bajas también reservan el nombre.
    const existente = await this.tenant.db.etiqueta.findFirst({
      where: {
        empresa_id: this.tenant.sesion.empresa_id,
        nombre,
        ...(id ? { id: { not: id } } : {}),
      },
      select: { id: true },
    });
    if (existente)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Ese nombre ya está registrado. Usa otro nombre para la etiqueta.',
      );
  }

  async crear(id: string, entrada: EtiquetaCrearEntrada) {
    const datos = etiquetaCrearSchema.parse(entrada);
    await this.nombreDisponible(datos.nombre);
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const creada = await this.tenant.db.etiqueta.createMany({
      data: {
        id,
        empresa_id,
        nombre: datos.nombre,
        color: datos.color ?? null,
        creado_por: membresia_id,
        actualizado_por: membresia_id,
      },
      skipDuplicates: true,
    });
    if (creada.count !== 1) throw new NotFoundException();
    return this.tenant.db.etiqueta.findUniqueOrThrow({
      where: { empresa_id_id: { empresa_id, id } },
    });
  }

  async actualizar(fila: Pick<Etiqueta, 'id' | 'version'>, cambios: CamposEtiquetaEdicion) {
    if (cambios.nombre !== undefined) await this.nombreDisponible(cambios.nombre, fila.id);
    return this.tenant.db.etiqueta.update({
      where: {
        empresa_id_id: { empresa_id: this.tenant.sesion.empresa_id, id: fila.id },
        version: fila.version,
      },
      data: { ...cambios, actualizado_por: this.tenant.sesion.membresia_id },
    });
  }

  retirar(fila: Pick<Etiqueta, 'id' | 'version'>) {
    return this.tenant.db.etiqueta.update({
      where: {
        empresa_id_id: { empresa_id: this.tenant.sesion.empresa_id, id: fila.id },
        version: fila.version,
      },
      data: { eliminado_en: new Date(), actualizado_por: this.tenant.sesion.membresia_id },
    });
  }
}
