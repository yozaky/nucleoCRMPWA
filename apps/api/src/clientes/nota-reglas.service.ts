import { Injectable, NotFoundException } from '@nestjs/common';
import { notaCrearEntradaSchema, type NotaCrearEntrada, type NotaActualizarEntrada } from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { DerechosService } from '../planes/derechos.service.js';
import type { Nota } from '../generated/prisma/client.js';
import { ClienteRelacionesService } from './cliente-relaciones.service.js';
import { ClienteReglasService } from './cliente-reglas.service.js';

type Edicion = Omit<NotaActualizarEntrada, 'version'>;
export type CamposNotaEdicion = { [K in keyof Edicion]?: Exclude<Edicion[K], undefined> };

/** Mantiene el bloqueo del cliente y comprueba referencias antes de persistir. */
@Injectable()
export class NotaReglasService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly relaciones: ClienteRelacionesService,
    private readonly autorizacion: AutorizacionService,
    private readonly derechos: DerechosService,
    private readonly clientes: ClienteReglasService,
  ) {}

  autorizar(cliente_id: string) {
    return this.relaciones.autorizarEscritura(cliente_id);
  }
  async localizar(id: string) {
    // Comprobar la vigencia del hijo después de esperar el bloqueo compartido con REST.
    await this.clientes.autorizarEscritura();
    const fila = await this.tenant.db.nota.findFirst({
      where: { empresa_id: this.tenant.sesion.empresa_id, id, eliminado_en: null },
      select: { cliente_id: true },
    });
    if (!fila) throw new NotFoundException();
    await this.autorizar(fila.cliente_id);
    return fila.cliente_id;
  }

  private async oportunidad(cliente_id: string, id: string | null | undefined) {
    if (id == null) return;
    const derechos = await this.derechos.vigentes();
    if (!derechos.capacidades.includes('crm_avanzado'))
      throw new ProblemException(
        403,
        'CAPACIDAD_NO_DISPONIBLE',
        'El plan no incluye oportunidades.',
      );
    const alcance = await this.autorizacion.alcance('crm.oportunidades');
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const filas = await this.tenant.db.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM oportunidad WHERE empresa_id=${empresa_id}::uuid AND id=${id}::uuid
        AND cliente_id=${cliente_id}::uuid AND eliminado_en IS NULL
        AND (${alcance === 'propios'}::boolean=false OR responsable_id=${membresia_id}::uuid)
      FOR SHARE`;
    if (!filas.length) throw new NotFoundException();
  }

  async crear(cliente_id: string, id: string, entrada: NotaCrearEntrada) {
    const datos = notaCrearEntradaSchema.parse(entrada);
    await this.oportunidad(cliente_id, datos.oportunidad_id);
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const creada = await this.tenant.db.nota.createMany({
      data: {
        ...datos,
        oportunidad_id: datos.oportunidad_id ?? null,
        id,
        cliente_id,
        empresa_id,
        autor_id: membresia_id,
        creado_por: membresia_id,
        actualizado_por: membresia_id,
      },
      skipDuplicates: true,
    });
    if (creada.count !== 1) throw new NotFoundException();
    return this.tenant.db.nota.findUniqueOrThrow({ where: { empresa_id_id: { empresa_id, id } } });
  }

  async actualizar(fila: Pick<Nota, 'id' | 'cliente_id' | 'version'>, cambios: CamposNotaEdicion) {
    await this.oportunidad(fila.cliente_id, cambios.oportunidad_id);
    return this.tenant.db.nota.update({
      where: {
        empresa_id_id: { empresa_id: this.tenant.sesion.empresa_id, id: fila.id },
        cliente_id: fila.cliente_id,
        version: fila.version,
      },
      data: { ...cambios, actualizado_por: this.tenant.sesion.membresia_id },
    });
  }

  retirar(fila: Pick<Nota, 'id' | 'cliente_id' | 'version'>) {
    return this.tenant.db.nota.update({
      where: {
        empresa_id_id: { empresa_id: this.tenant.sesion.empresa_id, id: fila.id },
        cliente_id: fila.cliente_id,
        version: fila.version,
      },
      data: { eliminado_en: new Date(), actualizado_por: this.tenant.sesion.membresia_id },
    });
  }
}
