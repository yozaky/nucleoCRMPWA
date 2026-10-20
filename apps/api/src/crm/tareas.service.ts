import { Injectable, NotFoundException } from '@nestjs/common';
import {
  crearId,
  tareasListaSchema,
  type TareaCrearEntrada,
  type TareaActualizarEntrada,
  type TareasConsulta,
} from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import type { Prisma, Tarea } from '../generated/prisma/client.js';
import { CrmAccesoService } from './crm-acceso.service.js';
import { OportunidadesService } from './oportunidades.service.js';
import { datosTarea } from './tarea-respuesta.js';
@Injectable()
export class TareasService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly acceso: CrmAccesoService,
    private readonly autorizacion: AutorizacionService,
    private readonly oportunidades: OportunidadesService,
    private readonly bitacora: BitacoraService,
  ) {}
  async filtro() {
    const alcance = await this.acceso.autorizar('crm.tareas');
    const clientes = await this.autorizacion.filtroPropiedad('clientes.ver', 'responsable_id');
    return {
      empresa_id: this.tenant.sesion.empresa_id,
      ...(alcance === 'propios' ? { asignada_a: this.tenant.sesion.membresia_id } : {}),
      OR: [
        { cliente_id: null },
        {
          cliente: {
            is: { eliminado_en: null, bloqueado_en: null, anonimizado_en: null, ...clientes },
          },
        },
      ],
    } satisfies Prisma.TareaWhereInput;
  }
  async recuperar(id: string, escritura = false) {
    await this.acceso.autorizar('crm.tareas', escritura);
    const where = await this.filtro();
    const r = await this.tenant.db.tarea.findFirst({
      where: { ...where, id },
      select: { cliente_id: true },
    });
    if (!r) throw new NotFoundException();
    if (r.cliente_id) await this.acceso.cliente(r.cliente_id);
    const f = await this.tenant.db.tarea.findFirst({ where: { ...where, id } });
    if (!f) throw new NotFoundException();
    return f;
  }
  async listar(c: TareasConsulta) {
    const base = await this.filtro();
    const { empresa_id, membresia_id } = this.tenant.sesion;
    let fecha: Prisma.DateTimeNullableFilter = {};
    if (c.vence) {
      const filas = await this.tenant.db.$queryRaw<
        Array<{ desde: Date; hasta: Date }>
      >`SELECT (((now() AT TIME ZONE zona_horaria)::date)::timestamp AT TIME ZONE zona_horaria) desde,((((now() AT TIME ZONE zona_horaria)::date)+1)::timestamp AT TIME ZONE zona_horaria) hasta FROM empresa WHERE id=${empresa_id}::uuid`;
      const f = filas[0];
      if (!f) throw new NotFoundException();
      fecha = c.vence === 'hoy' ? { gte: f.desde, lt: f.hasta } : { lt: f.desde };
    }
    const filas = await this.tenant.db.tarea.findMany({
      where: {
        AND: [
          base,
          { eliminado_en: null },
          c.cursor ? { id: { gt: c.cursor } } : {},
          c.mias ? { asignada_a: membresia_id } : {},
          c.vence ? { vence_en: fecha } : {},
          c.estado ? { estado: c.estado } : c.vence ? { estado: 'pendiente' } : {},
          c.q ? { titulo: { contains: c.q, mode: 'insensitive' } } : {},
        ],
      },
      orderBy: { id: 'asc' },
      take: c.limit + 1,
    });
    const datos = filas.slice(0, c.limit).map(datosTarea);
    return tareasListaSchema.parse({
      datos,
      siguiente_cursor: filas.length > c.limit ? (datos.at(-1)?.id ?? null) : null,
    });
  }
  async consultar(id: string) {
    const f = await this.recuperar(id);
    if (f.eliminado_en) throw new NotFoundException();
    return datosTarea(f);
  }
  async crear(
    e: TareaCrearEntrada,
    auditoria: DatosAuditoria,
    id = crearId(),
    dispositivo_id: string | null = null,
  ) {
    const alcance = await this.acceso.autorizar('crm.tareas', true);
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const asignada_a = e.asignada_a === undefined ? membresia_id : e.asignada_a;
    await this.acceso.persona(asignada_a, alcance);
    let cliente_id = e.cliente_id ?? null;
    if (e.oportunidad_id) {
      const op = await this.oportunidades.recuperar(e.oportunidad_id);
      if (op.eliminado_en) throw new NotFoundException();
      if (cliente_id && cliente_id !== op.cliente_id)
        throw new ProblemException(400, 'VALIDACION', 'La oportunidad corresponde a otro cliente.');
      cliente_id = op.cliente_id;
    }
    if (cliente_id) await this.acceso.cliente(cliente_id);
    const r = await this.tenant.db.tarea.createMany({
      data: {
        id,
        empresa_id,
        asignada_a,
        cliente_id,
        oportunidad_id: e.oportunidad_id ?? null,
        titulo: e.titulo,
        descripcion: e.descripcion ?? null,
        vence_en: e.vence_en ? new Date(e.vence_en) : null,
        recordar_en: e.recordar_en ? new Date(e.recordar_en) : null,
        prioridad: e.prioridad,
        estado: 'pendiente',
        completada_en: null,
        origen_tipo: 'manual',
        origen_id: null,
        creado_por: membresia_id,
        actualizado_por: membresia_id,
      },
      skipDuplicates: true,
    });
    if (r.count !== 1) throw new NotFoundException();
    await this.bitacora.registrar(
      { accion: 'crear', entidad_tipo: 'tarea', entidad_id: id },
      auditoria,
      dispositivo_id,
    );
    return datosTarea(
      await this.tenant.db.tarea.findUniqueOrThrow({
        where: { empresa_id_id: { empresa_id, id } },
      }),
    );
  }
  comprobarVersion(f: Tarea, v: number) {
    if (f.eliminado_en) throw new NotFoundException();
    if (f.version !== v)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'La tarea cambió. Actualiza antes de guardar.',
      );
  }
  async actualizar(id: string, e: TareaActualizarEntrada) {
    const f = await this.recuperar(id, true);
    this.comprobarVersion(f, e.version);
    if (e.asignada_a !== undefined)
      await this.acceso.persona(e.asignada_a, await this.autorizacion.alcance('crm.tareas'));
    const data: Prisma.TareaUncheckedUpdateInput = {
      actualizado_por: this.tenant.sesion.membresia_id,
    };
    for (const k of ['titulo', 'descripcion', 'prioridad', 'estado', 'asignada_a'] as const)
      if (e[k] !== undefined) Object.assign(data, { [k]: e[k] });
    for (const k of ['vence_en', 'recordar_en'] as const)
      if (e[k] !== undefined) Object.assign(data, { [k]: e[k] ? new Date(e[k]) : null });
    if (e.estado !== undefined)
      data.completada_en = e.estado === 'hecha' ? (f.completada_en ?? new Date()) : null;
    return datosTarea(
      await this.tenant.db.tarea.update({
        where: { empresa_id_id: { empresa_id: f.empresa_id, id }, version: f.version },
        data,
      }),
    );
  }
  completar(id: string, version: number) {
    return this.actualizar(id, { version, estado: 'hecha' });
  }
}
