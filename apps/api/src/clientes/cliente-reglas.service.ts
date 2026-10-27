import { Injectable, NotFoundException } from '@nestjs/common';
import {
  clienteCrearSchema,
  type ClienteCrearEntrada,
  type ClienteActualizarEntrada,
} from 'shared';
import type { Cliente } from '../generated/prisma/client.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { TenantGuard } from '../auth/tenant.guard.js';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { DerechosService } from '../planes/derechos.service.js';
import { LimitesService } from '../planes/limites.service.js';

type Edicion = Omit<ClienteActualizarEntrada, 'version'>;
export type CamposClienteEdicion = { [K in keyof Edicion]?: Exclude<Edicion[K], undefined> };

function definidos<T extends object>(datos: T): { [K in keyof T]: Exclude<T[K], undefined> } {
  return Object.fromEntries(Object.entries(datos).filter(([, valor]) => valor !== undefined)) as {
    [K in keyof T]: Exclude<T[K], undefined>;
  };
}

/** Reglas compartidas por REST y sync, dentro de la transacción de la petición. */
@Injectable()
export class ClienteReglasService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly autorizacion: AutorizacionService,
    private readonly membresias: TenantGuard,
    private readonly derechos: DerechosService,
    private readonly limites: LimitesService,
  ) {}

  async autorizarEscritura(): Promise<'todos' | 'propios'> {
    // Mismo orden que sync y administración: usuario, cupos y fila del cliente.
    await this.tenant.db
      .$queryRaw`SELECT id FROM usuario WHERE id=${this.tenant.sesion.usuario_id}::uuid FOR KEY SHARE`;
    await this.limites.bloquearEmpresa();
    // Los permisos pudieron cambiar mientras la petición esperaba el bloqueo.
    await this.membresias.canActivate();
    await this.autorizacion.exigir('clientes.editar', 'clientes.ver');
    const derechos = await this.derechos.vigentes();
    if (!derechos.capacidades.includes('crm'))
      throw new ProblemException(403, 'CAPACIDAD_NO_DISPONIBLE', 'El plan no incluye clientes.');
    if (derechos.modo !== 'escritura')
      throw new ProblemException(403, 'SIN_PERMISO', 'La suscripción no permite guardar cambios.');
    return this.autorizacion.alcance('clientes.editar');
  }

  async recuperar(id: string, alcance: 'todos' | 'propios'): Promise<Cliente | null> {
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const db = this.tenant.db;
    // El alcance se aplica antes de bloquear o recuperar datos de la fila.
    if (alcance === 'propios')
      await db.$queryRaw`SELECT id FROM cliente WHERE empresa_id=${empresa_id}::uuid
        AND id=${id}::uuid AND responsable_id=${membresia_id}::uuid FOR UPDATE`;
    else
      await db.$queryRaw`SELECT id FROM cliente WHERE empresa_id=${empresa_id}::uuid
        AND id=${id}::uuid FOR UPDATE`;
    return db.cliente.findFirst({
      where: { empresa_id, id, ...(alcance === 'propios' ? { responsable_id: membresia_id } : {}) },
    });
  }

  async responsable(id: string | null, alcance: 'todos' | 'propios'): Promise<void> {
    const { empresa_id, membresia_id } = this.tenant.sesion;
    if (alcance === 'propios' && id !== membresia_id)
      throw new ProblemException(403, 'SIN_PERMISO', 'Solo puedes asignarte tus propios clientes.');
    if (id === null) return;
    const ahora = new Date();
    const miembro = await this.tenant.db.membresia.findFirst({
      where: {
        empresa_id,
        id,
        estado: 'activa',
        eliminado_en: null,
        desde: { lte: ahora },
        OR: [{ hasta: null }, { hasta: { gt: ahora } }],
      },
      select: { id: true },
    });
    if (!miembro)
      throw new ProblemException(400, 'VALIDACION', 'Selecciona una persona activa del negocio.');
  }

  async crear(
    id: string,
    entrada: ClienteCrearEntrada,
    alcance: 'todos' | 'propios',
  ): Promise<Cliente> {
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const datos = definidos(clienteCrearSchema.parse(entrada));
    const responsable_id = datos.responsable_id === undefined ? membresia_id : datos.responsable_id;
    await this.responsable(responsable_id, alcance);
    return this.limites.ejecutar('clientes', 1n, async () => {
      const creada = await this.tenant.db.cliente.createMany({
        data: {
          ...datos,
          id,
          empresa_id,
          responsable_id,
          creado_por: membresia_id,
          actualizado_por: membresia_id,
        },
        skipDuplicates: true,
      });
      // No revelar una identidad ya usada fuera del alcance o de la empresa.
      if (creada.count !== 1) throw new NotFoundException();
      return this.tenant.db.cliente.findUniqueOrThrow({
        where: { empresa_id_id: { empresa_id, id } },
      });
    });
  }

  async actualizar(fila: Cliente, cambios: CamposClienteEdicion, alcance: 'todos' | 'propios') {
    if (fila.bloqueado_en || fila.anonimizado_en)
      throw new ProblemException(409, 'ESTADO_INVALIDO', 'El cliente no admite cambios.');
    if (cambios.acepta_contacto === true && !fila.acepta_contacto)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Para reactivar contacto registra una decisión de comunicaciones en la privacidad del cliente.',
      );
    if (cambios.responsable_id !== undefined)
      await this.responsable(cambios.responsable_id, alcance);
    return this.tenant.db.cliente.update({
      where: {
        empresa_id_id: { empresa_id: this.tenant.sesion.empresa_id, id: fila.id },
        version: fila.version,
      },
      data: { ...cambios, actualizado_por: this.tenant.sesion.membresia_id },
    });
  }

  async retirar(fila: Cliente) {
    return this.tenant.db.cliente.update({
      where: {
        empresa_id_id: { empresa_id: this.tenant.sesion.empresa_id, id: fila.id },
        version: fila.version,
      },
      data: { eliminado_en: new Date(), actualizado_por: this.tenant.sesion.membresia_id },
    });
  }
}
