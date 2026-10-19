import { Injectable, NotFoundException } from '@nestjs/common';
import {
  direccionCrearEntradaSchema,
  type DireccionCrearEntrada,
  type DireccionSyncActualizar,
} from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import type { Direccion } from '../generated/prisma/client.js';
import { ClienteReglasService } from './cliente-reglas.service.js';
import { ClienteRelacionesService } from './cliente-relaciones.service.js';

export type CamposDireccionEdicion = {
  [K in keyof DireccionSyncActualizar]?: Exclude<DireccionSyncActualizar[K], undefined>;
};

/** REST y sync comparten el bloqueo del padre y la persistencia, sin otra transacción. */
@Injectable()
export class DireccionReglasService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly clientes: ClienteReglasService,
    private readonly relaciones: ClienteRelacionesService,
  ) {}

  autorizar(cliente_id: string): Promise<void> {
    return this.relaciones.autorizarEscritura(cliente_id);
  }

  async localizar(id: string): Promise<string> {
    await this.clientes.autorizarEscritura();
    // Solo se obtiene la referencia; no se recuperan datos personales antes de validar al padre.
    const referencia = await this.tenant.db.direccion.findFirst({
      where: { empresa_id: this.tenant.sesion.empresa_id, id },
      select: { cliente_id: true },
    });
    if (!referencia) throw new NotFoundException();
    await this.autorizar(referencia.cliente_id);
    return referencia.cliente_id;
  }

  recuperar(cliente_id: string, id: string) {
    return this.tenant.db.direccion.findFirst({
      where: { empresa_id: this.tenant.sesion.empresa_id, cliente_id, id },
    });
  }

  async crear(cliente_id: string, id: string, entrada: DireccionCrearEntrada) {
    const datos = direccionCrearEntradaSchema.parse(entrada);
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const creada = await this.tenant.db.direccion.createMany({
      data: {
        ...datos,
        num_exterior: datos.num_exterior ?? null,
        num_interior: datos.num_interior ?? null,
        colonia: datos.colonia ?? null,
        municipio: datos.municipio ?? null,
        estado: datos.estado ?? null,
        cp: datos.cp ?? null,
        referencias: datos.referencias ?? null,
        id,
        cliente_id,
        empresa_id,
        creado_por: membresia_id,
        actualizado_por: membresia_id,
      },
      skipDuplicates: true,
    });
    // Una identidad usada bajo otro padre no revela esa fila ni aborta el lote SQL.
    if (creada.count !== 1) throw new NotFoundException();
    return this.tenant.db.direccion.findUniqueOrThrow({
      where: { empresa_id_id: { empresa_id, id } },
    });
  }

  actualizar(
    fila: Pick<Direccion, 'id' | 'cliente_id' | 'version'>,
    cambios: CamposDireccionEdicion,
  ) {
    return this.tenant.db.direccion.update({
      where: {
        empresa_id_id: { empresa_id: this.tenant.sesion.empresa_id, id: fila.id },
        cliente_id: fila.cliente_id,
        version: fila.version,
      },
      data: { ...cambios, actualizado_por: this.tenant.sesion.membresia_id },
    });
  }

  retirar(fila: Pick<Direccion, 'id' | 'cliente_id' | 'version'>) {
    return this.tenant.db.direccion.update({
      where: {
        empresa_id_id: { empresa_id: this.tenant.sesion.empresa_id, id: fila.id },
        cliente_id: fila.cliente_id,
        version: fila.version,
      },
      data: { eliminado_en: new Date(), actualizado_por: this.tenant.sesion.membresia_id },
    });
  }
}
