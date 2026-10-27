import { Injectable } from '@nestjs/common';
import {
  arcoDetalleSchema,
  arcoListaSchema,
  fechaLimiteArco,
  type ArcoCrear,
  type ArcoConsulta,
  type ArcoSeguimiento,
  sumarDiasHabilesArco,
  fechaCalendarioEmpresa,
} from 'shared';
import type { Prisma } from '../generated/prisma/client.js';
import { TenantContext } from '../common/tenant-context.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { PrivacidadAccesoService } from './privacidad-acceso.service.js';
const titularInclude = {
  cliente: { select: { nombre: true } },
  usuario: { select: { nombre: true } },
} as const;
type Fila = Prisma.SolicitudArcoGetPayload<{ include: typeof titularInclude }>;
@Injectable()
export class ArcoService {
  constructor(
    readonly tenant: TenantContext,
    readonly acceso: PrivacidadAccesoService,
    readonly bitacora: BitacoraService,
  ) {}
  private resumen(f: Fila) {
    return {
      id: f.id,
      version: f.version,
      cliente_id: f.cliente_id,
      usuario_id: f.usuario_id,
      titular_nombre: f.cliente?.nombre ?? f.usuario?.nombre ?? 'Titular',
      solicitante: f.solicitante,
      derecho: f.derecho,
      estado: f.estado,
      recibida_en: f.recibida_en.toISOString(),
      fecha_limite: f.fecha_limite.toISOString().slice(0, 10),
      ampliada_en: f.ampliada_en?.toISOString() ?? null,
      identidad_verificada_en: f.identidad_verificada_en?.toISOString() ?? null,
      resuelta_en: f.resuelta_en?.toISOString() ?? null,
    };
  }
  async zona() {
    return (
      await this.tenant.db.empresa.findUniqueOrThrow({
        where: { id: this.tenant.sesion.empresa_id },
        select: { zona_horaria: true },
      })
    ).zona_horaria;
  }
  async fila(id: string) {
    const f = await this.tenant.db.solicitudArco.findFirst({
      where: { id, empresa_id: this.tenant.sesion.empresa_id },
      include: titularInclude,
    });
    if (!f) throw new ProblemException(404, 'NO_ENCONTRADO', 'No se encontró la solicitud.');
    return f;
  }
  async listar(q: ArcoConsulta) {
    await this.acceso.exigir();
    const filas = await this.tenant.db.solicitudArco.findMany({
      where: {
        empresa_id: this.tenant.sesion.empresa_id,
        ...(q.estado ? { estado: q.estado } : {}),
        ...(q.derecho ? { derecho: q.derecho } : {}),
        ...(q.cliente_id ? { cliente_id: q.cliente_id } : {}),
        ...(q.cursor ? { id: { lt: q.cursor } } : {}),
      },
      orderBy: { id: 'desc' },
      take: q.limit + 1,
      include: titularInclude,
    });
    const datos = filas.slice(0, q.limit);
    return arcoListaSchema.parse({
      datos: datos.map((f) => this.resumen(f)),
      siguiente_cursor: filas.length > q.limit ? datos.at(-1)?.id : null,
      zona_horaria: await this.zona(),
    });
  }
  async consultar(id: string) {
    await this.acceso.exigir();
    const f = await this.fila(id);
    const eventos = await this.tenant.db.eventoArco.findMany({
      where: { empresa_id: f.empresa_id, solicitud_id: id },
      orderBy: { id: 'desc' },
      take: 100,
    });
    return arcoDetalleSchema.parse({
      solicitud: {
        ...this.resumen(f),
        contacto: f.contacto,
        descripcion: f.descripcion,
        resolucion: f.resolucion,
      },
      historial: eventos.map((e) => ({
        id: e.id,
        accion: e.accion,
        estado: e.estado,
        fecha_limite: e.fecha_limite.toISOString().slice(0, 10),
        comentario: e.comentario,
        ocurrio_en: e.ocurrio_en.toISOString(),
      })),
      zona_horaria: await this.zona(),
    });
  }
  async seguir(id: string, e: ArcoSeguimiento, a: DatosAuditoria) {
    await this.acceso.exigir(true);
    const f = await this.fila(id);
    if (f.version !== e.version)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'La solicitud cambió. Consulta antes de continuar.',
      );
    if (f.estado === 'atendida' || f.estado === 'rechazada')
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'La solicitud está resuelta y conserva su historial.',
      );
    const data: Prisma.SolicitudArcoUpdateInput = {};
    let comentario: string | null = null;
    if (e.accion === 'iniciar') {
      if (f.estado !== 'recibida')
        throw new ProblemException(409, 'ESTADO_INVALIDO', 'La solicitud ya está en proceso.');
      data.estado = 'en_proceso';
    } else if (e.accion === 'verificar_identidad') {
      if (f.identidad_verificada_en)
        throw new ProblemException(409, 'ESTADO_INVALIDO', 'La verificación ya está registrada.');
      data.identidad_verificada_en = new Date();
      comentario = e.motivo;
    } else if (e.accion === 'revisar_plazo') {
      const recepcion = fechaCalendarioEmpresa(f.recibida_en, await this.zona());
      const maximo = new Date(recepcion + 'T00:00:00Z');
      maximo.setUTCDate(maximo.getUTCDate() + 366);
      if (e.fecha_limite < recepcion || e.fecha_limite > maximo.toISOString().slice(0, 10))
        throw new ProblemException(
          400,
          'VALIDACION',
          'Revisa la fecha; debe estar entre la recepción y un año después.',
        );
      data.fecha_limite = new Date(e.fecha_limite + 'T00:00:00Z');
      comentario = e.motivo;
    } else if (e.accion === 'ampliar') {
      if (f.ampliada_en)
        throw new ProblemException(
          409,
          'ESTADO_INVALIDO',
          'La ampliación ya fue registrada. Solo se permite una.',
        );
      data.ampliada_en = new Date();
      data.fecha_limite = new Date(
        sumarDiasHabilesArco(f.fecha_limite.toISOString().slice(0, 10)) + 'T00:00:00Z',
      );
      comentario = e.motivo;
    } else {
      if (e.accion === 'atender' && !f.identidad_verificada_en)
        throw new ProblemException(
          409,
          'ESTADO_INVALIDO',
          'Registra la verificación de identidad antes de atender la solicitud.',
        );
      data.estado = e.accion === 'atender' ? 'atendida' : 'rechazada';
      data.resuelta_en = new Date();
      data.resolucion = e.resolucion;
      comentario = e.resolucion;
    }
    const d = await this.tenant.db.solicitudArco.update({ where: { id }, data });
    await this.tenant.db.eventoArco.create({
      data: {
        empresa_id: f.empresa_id,
        solicitud_id: id,
        registrado_por: this.tenant.sesion.membresia_id,
        accion: e.accion,
        estado: d.estado,
        fecha_limite: d.fecha_limite,
        comentario,
      },
    });
    await this.bitacora.registrar(
      { accion: 'arco', entidad_tipo: 'solicitud_arco_seguimiento', entidad_id: id },
      a,
    );
    return this.consultar(id);
  }
  async crear(e: ArcoCrear, a: DatosAuditoria) {
    await this.acceso.exigir(true);
    const db = this.tenant.db,
      empresa_id = this.tenant.sesion.empresa_id;
    const existente = await db.solicitudArco.findFirst({ where: { empresa_id, id: e.id } });
    if (existente) {
      if (
        ['cliente_id', 'usuario_id', 'derecho', 'solicitante', 'contacto', 'descripcion'].some(
          (k) => existente[k as keyof typeof existente] !== e[k as keyof ArcoCrear],
        )
      )
        throw new ProblemException(
          409,
          'VERSION_CONFLICT',
          'Este identificador ya registra otra solicitud.',
        );
      return this.consultar(e.id);
    }
    const valido = e.cliente_id
      ? await db.cliente.findFirst({
          where: { empresa_id, id: e.cliente_id, eliminado_en: null },
          select: { id: true },
        })
      : await db.membresia.findFirst({
          where: { empresa_id, usuario_id: e.usuario_id! },
          select: { id: true },
        });
    if (!valido)
      throw new ProblemException(
        404,
        'NO_ENCONTRADO',
        'No se encontró el titular en esta empresa.',
      );
    const ahora = new Date(),
      fecha_limite = new Date(fechaLimiteArco(ahora, await this.zona()) + 'T00:00:00Z');
    const alta = await db.solicitudArco.createMany({
      data: [
        {
          ...e,
          empresa_id,
          creado_por: this.tenant.sesion.membresia_id,
          recibida_en: ahora,
          fecha_limite,
        },
      ],
      skipDuplicates: true,
    });
    if (!alta.count)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'El identificador ya está en uso. Crea una nueva solicitud.',
      );
    await db.eventoArco.create({
      data: {
        empresa_id,
        solicitud_id: e.id,
        registrado_por: this.tenant.sesion.membresia_id,
        accion: 'recibir',
        estado: 'recibida',
        fecha_limite,
      },
    });
    await this.bitacora.registrar(
      { accion: 'arco', entidad_tipo: 'solicitud_arco', entidad_id: e.id },
      a,
    );
    return this.consultar(e.id);
  }
}
