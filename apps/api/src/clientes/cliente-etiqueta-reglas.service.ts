import { Injectable, NotFoundException } from '@nestjs/common';
import type { ClienteEtiqueta } from '../generated/prisma/client.js';
import { TenantContext } from '../common/tenant-context.js';
import { ClienteReglasService } from './cliente-reglas.service.js';
import { ClienteRelacionesService } from './cliente-relaciones.service.js';
import { EtiquetaReglasService } from './etiqueta-reglas.service.js';
import { seleccionClienteEtiqueta } from './cliente-etiqueta-respuesta.js';

/** REST y sync conservan usuario -> cupos -> cliente -> etiqueta -> asociación. */
@Injectable()
export class ClienteEtiquetaReglasService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly clientes: ClienteReglasService,
    private readonly relaciones: ClienteRelacionesService,
    private readonly etiquetas: EtiquetaReglasService,
  ) {}

  async autorizar(cliente_id: string, etiqueta_id: string): Promise<void> {
    await this.relaciones.autorizarEscritura(cliente_id);
    await this.etiquetas.bloquearVigente(etiqueta_id);
  }

  async localizar(id: string, vigente: boolean): Promise<ClienteEtiqueta> {
    await this.clientes.autorizarEscritura();
    const referencia = await this.tenant.db.clienteEtiqueta.findFirst({
      where: { empresa_id: this.tenant.sesion.empresa_id, id },
      select: { cliente_id: true, etiqueta_id: true },
    });
    if (!referencia) throw new NotFoundException();
    await this.relaciones.autorizarEscritura(referencia.cliente_id);
    if (vigente) await this.etiquetas.bloquearVigente(referencia.etiqueta_id);
    // Retirar sigue permitido cuando el catálogo ya retiró la etiqueta.
    else if (!(await this.etiquetas.recuperar(referencia.etiqueta_id)))
      throw new NotFoundException();
    const fila = await this.recuperar(referencia.cliente_id, id);
    if (!fila) throw new NotFoundException();
    return fila;
  }

  async recuperar(cliente_id: string, id: string) {
    const { empresa_id } = this.tenant.sesion;
    await this.tenant.db.$queryRaw`SELECT id FROM cliente_etiqueta
      WHERE empresa_id=${empresa_id}::uuid AND cliente_id=${cliente_id}::uuid
        AND id=${id}::uuid FOR UPDATE`;
    return this.tenant.db.clienteEtiqueta.findFirst({
      where: { empresa_id, cliente_id, id },
      select: seleccionClienteEtiqueta,
    });
  }

  async comprobarIdentidad(id: string, cliente_id: string, etiqueta_id: string): Promise<void> {
    const referencia = await this.tenant.db.clienteEtiqueta.findFirst({
      where: { empresa_id: this.tenant.sesion.empresa_id, id },
      select: { cliente_id: true, etiqueta_id: true },
    });
    if (
      referencia &&
      (referencia.cliente_id !== cliente_id || referencia.etiqueta_id !== etiqueta_id)
    )
      throw new NotFoundException();
  }

  async buscarPar(cliente_id: string, etiqueta_id: string) {
    const { empresa_id } = this.tenant.sesion;
    await this.tenant.db.$queryRaw`SELECT id FROM cliente_etiqueta
      WHERE empresa_id=${empresa_id}::uuid AND cliente_id=${cliente_id}::uuid
        AND etiqueta_id=${etiqueta_id}::uuid FOR UPDATE`;
    return this.tenant.db.clienteEtiqueta.findUnique({
      where: {
        empresa_id_cliente_id_etiqueta_id: {
          empresa_id: this.tenant.sesion.empresa_id,
          cliente_id,
          etiqueta_id,
        },
      },
      select: seleccionClienteEtiqueta,
    });
  }

  async crear(cliente_id: string, etiqueta_id: string, id: string) {
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const creada = await this.tenant.db.clienteEtiqueta.createMany({
      data: {
        id,
        empresa_id,
        cliente_id,
        etiqueta_id,
        creado_por: membresia_id,
        actualizado_por: membresia_id,
      },
      skipDuplicates: true,
    });
    // Una identidad de otro padre nunca se revela ni aborta el resto del lote.
    if (creada.count !== 1) throw new NotFoundException();
    return this.tenant.db.clienteEtiqueta.findUniqueOrThrow({
      where: { empresa_id_id: { empresa_id, id } },
      select: seleccionClienteEtiqueta,
    });
  }

  cambiarEstado(fila: ClienteEtiqueta, eliminado_en: Date | null) {
    return this.tenant.db.clienteEtiqueta.update({
      where: {
        empresa_id_id: { empresa_id: this.tenant.sesion.empresa_id, id: fila.id },
        cliente_id: fila.cliente_id,
        etiqueta_id: fila.etiqueta_id,
        version: fila.version,
      },
      data: { eliminado_en, actualizado_por: this.tenant.sesion.membresia_id },
      select: seleccionClienteEtiqueta,
    });
  }
}
