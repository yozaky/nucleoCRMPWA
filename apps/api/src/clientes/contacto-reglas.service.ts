import { Injectable, NotFoundException } from '@nestjs/common';
import {
  contactoCrearEntradaSchema,
  type ContactoCrearEntrada,
  type ContactoSyncActualizar,
} from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import type { Contacto } from '../generated/prisma/client.js';
import { ClienteReglasService } from './cliente-reglas.service.js';
import { ClienteRelacionesService } from './cliente-relaciones.service.js';

export type CamposContactoEdicion = {
  [K in keyof ContactoSyncActualizar]?: Exclude<ContactoSyncActualizar[K], undefined>;
};

/** REST y sync comparten el bloqueo del padre y la persistencia, sin otra transacción. */
@Injectable()
export class ContactoReglasService {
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
    const referencia = await this.tenant.db.contacto.findFirst({
      where: { empresa_id: this.tenant.sesion.empresa_id, id },
      select: { cliente_id: true },
    });
    if (!referencia) throw new NotFoundException();
    await this.autorizar(referencia.cliente_id);
    return referencia.cliente_id;
  }

  recuperar(cliente_id: string, id: string) {
    return this.tenant.db.contacto.findFirst({
      where: { empresa_id: this.tenant.sesion.empresa_id, cliente_id, id },
    });
  }

  async crear(cliente_id: string, id: string, entrada: ContactoCrearEntrada) {
    const datos = contactoCrearEntradaSchema.parse(entrada);
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const creada = await this.tenant.db.contacto.createMany({
      data: {
        ...datos,
        puesto: datos.puesto ?? null,
        correo: datos.correo ?? null,
        telefono: datos.telefono ?? null,
        whatsapp: datos.whatsapp ?? null,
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
    return this.tenant.db.contacto.findUniqueOrThrow({
      where: { empresa_id_id: { empresa_id, id } },
    });
  }

  actualizar(
    fila: Pick<Contacto, 'id' | 'cliente_id' | 'version'>,
    cambios: CamposContactoEdicion,
  ) {
    return this.tenant.db.contacto.update({
      where: {
        empresa_id_id: { empresa_id: this.tenant.sesion.empresa_id, id: fila.id },
        cliente_id: fila.cliente_id,
        version: fila.version,
      },
      data: { ...cambios, actualizado_por: this.tenant.sesion.membresia_id },
    });
  }

  retirar(fila: Pick<Contacto, 'id' | 'cliente_id' | 'version'>) {
    return this.tenant.db.contacto.update({
      where: {
        empresa_id_id: { empresa_id: this.tenant.sesion.empresa_id, id: fila.id },
        cliente_id: fila.cliente_id,
        version: fila.version,
      },
      data: { eliminado_en: new Date(), actualizado_por: this.tenant.sesion.membresia_id },
    });
  }
}
