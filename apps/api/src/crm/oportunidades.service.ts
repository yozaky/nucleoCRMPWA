import { Injectable, NotFoundException } from '@nestjs/common';
import {
  crearId,
  oportunidadesListaSchema,
  type OportunidadCrearEntrada,
  type OportunidadActualizarEntrada,
  type OportunidadesConsulta,
} from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import type { Oportunidad, Prisma } from '../generated/prisma/client.js';
import { CrmAccesoService } from './crm-acceso.service.js';
import { datosOportunidad } from './oportunidad-respuesta.js';
import type { OportunidadMover } from 'shared';
import { ActividadesService } from './actividades.service.js';

@Injectable()
export class OportunidadesService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly acceso: CrmAccesoService,
    private readonly autorizacion: AutorizacionService,
    private readonly bitacora: BitacoraService,
    private readonly actividades: ActividadesService,
  ) {}
  async filtro() {
    const alcance = await this.acceso.autorizar('crm.oportunidades');
    const clientes = await this.autorizacion.filtroPropiedad('clientes.ver', 'responsable_id');
    return {
      empresa_id: this.tenant.sesion.empresa_id,
      ...(alcance === 'propios' ? { responsable_id: this.tenant.sesion.membresia_id } : {}),
      cliente: {
        is: { eliminado_en: null, bloqueado_en: null, anonimizado_en: null, ...clientes },
      },
    } satisfies Prisma.OportunidadWhereInput;
  }
  async recuperar(id: string, escritura = false) {
    await this.acceso.autorizar('crm.oportunidades', escritura);
    const where = await this.filtro();
    const referencia = await this.tenant.db.oportunidad.findFirst({
      where: { ...where, id },
      select: { cliente_id: true },
    });
    if (!referencia) throw new NotFoundException();
    await this.acceso.cliente(referencia.cliente_id);
    const fila = await this.tenant.db.oportunidad.findFirst({ where: { ...where, id } });
    if (!fila) throw new NotFoundException();
    return fila;
  }
  async listar(consulta: OportunidadesConsulta) {
    const where = await this.filtro();
    if (consulta.cliente_id) await this.acceso.cliente(consulta.cliente_id);
    const filas = await this.tenant.db.oportunidad.findMany({
      where: {
        AND: [
          where,
          { eliminado_en: null },
          consulta.cursor ? { id: { gt: consulta.cursor } } : {},
          consulta.cliente_id ? { cliente_id: consulta.cliente_id } : {},
          consulta.etapa_id ? { etapa_id: consulta.etapa_id } : {},
          consulta.responsable_id ? { responsable_id: consulta.responsable_id } : {},
          consulta.q ? { titulo: { contains: consulta.q, mode: 'insensitive' } } : {},
        ],
      },
      orderBy: { id: 'asc' },
      take: consulta.limit + 1,
    });
    const datos = filas.slice(0, consulta.limit).map(datosOportunidad);
    return oportunidadesListaSchema.parse({
      datos,
      siguiente_cursor: filas.length > consulta.limit ? (datos.at(-1)?.id ?? null) : null,
    });
  }
  async consultar(id: string) {
    const f = await this.recuperar(id);
    if (f.eliminado_en) throw new NotFoundException();
    return datosOportunidad(f);
  }
  async crear(
    entrada: OportunidadCrearEntrada,
    auditoria: DatosAuditoria,
    id = crearId(),
    dispositivo_id: string | null = null,
  ) {
    const alcance = await this.acceso.autorizar('crm.oportunidades', true);
    await this.acceso.cliente(entrada.cliente_id);
    const responsable_id =
      entrada.responsable_id === undefined
        ? this.tenant.sesion.membresia_id
        : entrada.responsable_id;
    await this.acceso.persona(responsable_id, alcance);
    const etapa = await this.acceso.etapa(entrada.etapa_id);
    if (etapa.tipo !== 'abierta')
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Crea la oportunidad en una etapa abierta.',
      );
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const creada = await this.tenant.db.oportunidad.createMany({
      data: {
        id,
        empresa_id,
        cliente_id: entrada.cliente_id,
        etapa_id: etapa.id,
        responsable_id,
        titulo: entrada.titulo,
        monto_estimado: entrada.monto_estimado ?? null,
        cierre_estimado: entrada.cierre_estimado ? new Date(entrada.cierre_estimado) : null,
        motivo_perdida: null,
        cerrada_en: null,
        creado_por: membresia_id,
        actualizado_por: membresia_id,
      },
      skipDuplicates: true,
    });
    if (creada.count !== 1) throw new NotFoundException();
    await this.bitacora.registrar(
      { accion: 'crear', entidad_tipo: 'oportunidad', entidad_id: id },
      auditoria,
      dispositivo_id,
    );
    return datosOportunidad(
      await this.tenant.db.oportunidad.findUniqueOrThrow({
        where: { empresa_id_id: { empresa_id, id } },
      }),
    );
  }
  comprobarVersion(f: Oportunidad, version: number) {
    if (f.eliminado_en) throw new NotFoundException();
    if (f.version !== version)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'La oportunidad cambió. Actualiza antes de guardar.',
      );
  }
  async retirarSync(f: Oportunidad) {
    const actual = await this.recuperar(f.id, true);
    this.comprobarVersion(actual, f.version);
    return datosOportunidad(
      await this.tenant.db.oportunidad.update({
        where: {
          empresa_id_id: { empresa_id: actual.empresa_id, id: actual.id },
          version: actual.version,
        },
        data: { eliminado_en: new Date(), actualizado_por: this.tenant.sesion.membresia_id },
      }),
    );
  }
  async actualizar(id: string, entrada: OportunidadActualizarEntrada) {
    const fila = await this.recuperar(id, true);
    this.comprobarVersion(fila, entrada.version);
    if (entrada.responsable_id !== undefined)
      await this.acceso.persona(
        entrada.responsable_id,
        await this.autorizacion.alcance('crm.oportunidades'),
      );
    const data: Prisma.OportunidadUncheckedUpdateInput = {
      actualizado_por: this.tenant.sesion.membresia_id,
    };
    if (entrada.titulo !== undefined) data.titulo = entrada.titulo;
    if (entrada.responsable_id !== undefined) data.responsable_id = entrada.responsable_id;
    if (entrada.monto_estimado !== undefined) data.monto_estimado = entrada.monto_estimado;
    if (entrada.cierre_estimado !== undefined)
      data.cierre_estimado = entrada.cierre_estimado ? new Date(entrada.cierre_estimado) : null;
    return datosOportunidad(
      await this.tenant.db.oportunidad.update({
        where: { empresa_id_id: { empresa_id: fila.empresa_id, id }, version: fila.version },
        data,
      }),
    );
  }

  async mover(id: string, entrada: OportunidadMover) {
    const fila = await this.recuperar(id, true);
    this.comprobarVersion(fila, entrada.version);
    const etapa = await this.acceso.etapa(entrada.etapa_id);
    if (etapa.tipo === 'perdida' && !entrada.motivo_perdida)
      throw new ProblemException(400, 'VALIDACION', 'Indica por qué se perdió la oportunidad.');
    if (etapa.tipo !== 'perdida' && entrada.motivo_perdida)
      throw new ProblemException(
        400,
        'VALIDACION',
        'El motivo de pérdida corresponde a una etapa perdida.',
      );
    if (fila.etapa_id === etapa.id) return datosOportunidad(fila);
    const anterior = await this.acceso.etapa(fila.etapa_id);
    const final = await this.tenant.db.oportunidad.update({
      where: { empresa_id_id: { empresa_id: fila.empresa_id, id }, version: fila.version },
      data: {
        etapa_id: etapa.id,
        motivo_perdida: etapa.tipo === 'perdida' ? (entrada.motivo_perdida ?? null) : null,
        cerrada_en: etapa.tipo === 'abierta' ? null : new Date(),
        actualizado_por: this.tenant.sesion.membresia_id,
      },
    });
    await this.actividades.cambioEtapa(fila.cliente_id, id, anterior.nombre, etapa.nombre);
    return datosOportunidad(final);
  }
}
