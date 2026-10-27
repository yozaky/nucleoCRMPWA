import { Injectable } from '@nestjs/common';
import {
  privacidadClienteRespuestaSchema,
  publicacionAvisoNegocioSchema,
  type ConsentimientoClienteEntrada,
} from 'shared';
import type { Prisma } from '../generated/prisma/client.js';
import { TenantContext } from '../common/tenant-context.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { TenantGuard } from '../auth/tenant.guard.js';
import { LimitesService } from '../planes/limites.service.js';
import { DerechosService } from '../planes/derechos.service.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
type FilaConsentimiento = Prisma.ConsentimientoGetPayload<{
  include: { aviso: { select: { version: true } } };
}>;
const avisoInclude = { aviso: { select: { version: true } } } as const;
@Injectable()
export class PrivacidadClienteService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly autorizacion: AutorizacionService,
    private readonly membresias: TenantGuard,
    private readonly limites: LimitesService,
    private readonly derechos: DerechosService,
    private readonly bitacora: BitacoraService,
  ) {}
  private async acceso(escritura = false) {
    if (escritura) {
      await this.tenant.db
        .$queryRaw`SELECT id FROM usuario WHERE id=${this.tenant.sesion.usuario_id}::uuid FOR KEY SHARE`;
      await this.limites.bloquearEmpresa();
      await this.membresias.canActivate();
    } else
      await this.tenant.db
        .$queryRaw`SELECT id FROM empresa WHERE id=${this.tenant.sesion.empresa_id}::uuid FOR SHARE`;
    await this.autorizacion.exigir('privacidad.administrar', 'clientes.ver');
    const d = await this.derechos.vigentes();
    if (d.modo === 'exportacion' || (escritura && d.modo !== 'escritura'))
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'La suscripción no permite esta operación de privacidad.',
      );
  }
  private async cliente(id: string, version?: number) {
    const empresa_id = this.tenant.sesion.empresa_id;
    if (version !== undefined)
      await this.tenant.db
        .$queryRaw`SELECT id FROM cliente WHERE empresa_id=${empresa_id}::uuid AND id=${id}::uuid FOR UPDATE`;
    const c = await this.tenant.db.cliente.findFirst({
      where: { empresa_id, id, eliminado_en: null },
      select: {
        id: true,
        nombre: true,
        version: true,
        acepta_contacto: true,
        aviso_entregado_en: true,
        bloqueado_en: true,
        anonimizado_en: true,
        responsable_id: true,
      },
    });
    if (!c) throw new ProblemException(404, 'NO_ENCONTRADO', 'No se encontró el cliente.');
    await this.autorizacion.verificarPropiedad('clientes.ver', c.responsable_id);
    if (version !== undefined && c.version !== version)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'El cliente cambió. Consulta su privacidad antes de continuar.',
      );
    return c;
  }
  private async aviso() {
    const empresa_id = this.tenant.sesion.empresa_id;
    const a = await this.tenant.db.avisoNegocio.findFirst({
      where: { empresa_id, eliminado_en: null },
      select: { id: true, publicacion: true },
    });
    if (!a?.publicacion) return null;
    const p = publicacionAvisoNegocioSchema.parse(a.publicacion);
    const v = await this.tenant.db.avisoPrivacidadVersion.findFirst({
      where: {
        empresa_id,
        tipo: 'simplificado',
        version: `negocio-${a.id}-${p.version}`,
        vigente_hasta: null,
        vigente_desde: { lte: new Date() },
      },
      select: { id: true, version: true },
    });
    return v ? { ...v, publicacion_id: a.id, borrador: true as const } : null;
  }
  private async exigirAviso(id: string) {
    const a = await this.aviso();
    if (!a || a.id !== id)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'El aviso publicado cambió o fue retirado. Consulta antes de continuar.',
      );
  }
  private dto(c: FilaConsentimiento) {
    return {
      id: c.id,
      version: c.version,
      finalidad: c.finalidad,
      otorgado: c.otorgado,
      aviso_version_id: c.aviso_version_id,
      aviso_version: c.aviso.version,
      medio: c.medio,
      otorgado_en: c.otorgado_en.toISOString(),
      revocado_en: c.revocado_en?.toISOString() ?? null,
    };
  }
  async consultar(id: string, q: { limit: number; cursor?: string | undefined } = { limit: 50 }) {
    await this.acceso();
    const c = await this.cliente(id),
      empresa_id = this.tenant.sesion.empresa_id,
      db = this.tenant.db;
    const empresa = await db.empresa.findUniqueOrThrow({
      where: { id: empresa_id },
      select: { zona_horaria: true },
    });
    const where = { empresa_id, cliente_id: id, eliminado_en: null };
    const historial = await db.consentimiento.findMany({
      where: { ...where, ...(q.cursor ? { id: { lt: q.cursor } } : {}) },
      orderBy: { id: 'desc' },
      take: q.limit + 1,
      include: avisoInclude,
    });
    const actuales = await Promise.all(
      (['principal', 'comunicaciones', 'marketing'] as const).map((finalidad) =>
        db.consentimiento.findFirst({
          where: { ...where, finalidad },
          orderBy: { id: 'desc' },
          include: avisoInclude,
        }),
      ),
    );
    const entrega = await db.entregaAviso.findFirst({
      where: { empresa_id, cliente_id: id },
      orderBy: { id: 'desc' },
      include: avisoInclude,
    });
    const filas = historial.slice(0, q.limit);
    return privacidadClienteRespuestaSchema.parse({
      cliente: {
        id: c.id,
        nombre: c.nombre,
        version: c.version,
        acepta_contacto: c.acepta_contacto,
        aviso_entregado_en: c.aviso_entregado_en?.toISOString() ?? null,
        bloqueado_en: c.bloqueado_en?.toISOString() ?? null,
        anonimizado_en: c.anonimizado_en?.toISOString() ?? null,
      },
      zona_horaria: empresa.zona_horaria,
      aviso_vigente: await this.aviso(),
      ultima_entrega: entrega
        ? {
            id: entrega.id,
            aviso_version_id: entrega.aviso_version_id,
            aviso_version: entrega.aviso.version,
            medio: entrega.medio,
            entregado_en: entrega.entregado_en.toISOString(),
          }
        : null,
      actuales: actuales.filter((f): f is FilaConsentimiento => f !== null).map((f) => this.dto(f)),
      historial: {
        datos: filas.map((f) => this.dto(f)),
        siguiente_cursor: historial.length > q.limit ? (filas.at(-1)?.id ?? null) : null,
      },
    });
  }
  private operativo(c: { bloqueado_en: Date | null; anonimizado_en: Date | null }) {
    if (c.bloqueado_en || c.anonimizado_en)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'El cliente está bloqueado o anonimizado. No se puede registrar una nueva autorización o entrega.',
      );
  }
  async entregar(
    id: string,
    e: { version: number; aviso_version_id: string; medio: ConsentimientoClienteEntrada['medio'] },
    auditoria: DatosAuditoria,
  ) {
    await this.acceso(true);
    this.operativo(await this.cliente(id, e.version));
    await this.exigirAviso(e.aviso_version_id);
    const d = await this.tenant.db.entregaAviso.create({
      data: {
        empresa_id: this.tenant.sesion.empresa_id,
        cliente_id: id,
        aviso_version_id: e.aviso_version_id,
        medio: e.medio,
        registrado_por: this.tenant.sesion.membresia_id,
      },
    });
    await this.tenant.db.cliente.update({
      where: { id },
      data: {
        aviso_entregado_en: d.entregado_en,
        actualizado_por: this.tenant.sesion.membresia_id,
      },
    });
    await this.bitacora.registrar(
      { accion: 'crear', entidad_tipo: 'entrega_aviso', entidad_id: d.id },
      auditoria,
    );
    return this.consultar(id);
  }
  async registrar(id: string, e: ConsentimientoClienteEntrada, auditoria: DatosAuditoria) {
    await this.acceso(true);
    this.operativo(await this.cliente(id, e.cliente_version));
    await this.exigirAviso(e.aviso_version_id);
    const d = await this.tenant.db.consentimiento.create({
      data: {
        empresa_id: this.tenant.sesion.empresa_id,
        cliente_id: id,
        finalidad: e.finalidad,
        otorgado: e.otorgado,
        aviso_version_id: e.aviso_version_id,
        medio: e.medio,
        creado_por: this.tenant.sesion.membresia_id,
        actualizado_por: this.tenant.sesion.membresia_id,
      },
    });
    await this.tenant.db.cliente.update({
      where: { id },
      data: {
        actualizado_por: this.tenant.sesion.membresia_id,
        ...(e.finalidad === 'comunicaciones' ? { acepta_contacto: e.otorgado } : {}),
      },
    });
    await this.bitacora.registrar(
      { accion: 'crear', entidad_tipo: 'consentimiento', entidad_id: d.id },
      auditoria,
    );
    return this.consultar(id);
  }
  async revocar(
    id: string,
    consentimientoId: string,
    e: { cliente_version: number; version: number },
    auditoria: DatosAuditoria,
  ) {
    await this.acceso(true);
    await this.cliente(id, e.cliente_version);
    const empresa_id = this.tenant.sesion.empresa_id;
    const d = await this.tenant.db.consentimiento.findFirst({
      where: { empresa_id, id: consentimientoId, cliente_id: id, eliminado_en: null },
    });
    if (!d)
      throw new ProblemException(
        404,
        'NO_ENCONTRADO',
        'No se encontró el consentimiento del cliente.',
      );
    if (d.version !== e.version)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'El consentimiento cambió. Consulta de nuevo.',
      );
    if (d.revocado_en) return this.consultar(id);
    if (!d.otorgado)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Este registro indica que no se otorgó consentimiento.',
      );
    const ultimo = await this.tenant.db.consentimiento.findFirst({
      where: { empresa_id, cliente_id: id, finalidad: d.finalidad, eliminado_en: null },
      orderBy: { id: 'desc' },
      select: { id: true },
    });
    await this.tenant.db.consentimiento.update({
      where: { id: d.id },
      data: { revocado_en: new Date(), actualizado_por: this.tenant.sesion.membresia_id },
    });
    await this.tenant.db.cliente.update({
      where: { id },
      data: {
        actualizado_por: this.tenant.sesion.membresia_id,
        ...(d.finalidad === 'comunicaciones' && ultimo?.id === d.id
          ? { acepta_contacto: false }
          : {}),
      },
    });
    await this.bitacora.registrar(
      { accion: 'actualizar', entidad_tipo: 'consentimiento_revocacion', entidad_id: d.id },
      auditoria,
    );
    return this.consultar(id);
  }
  async oponerse(id: string, version: number, auditoria: DatosAuditoria) {
    await this.acceso(true);
    await this.cliente(id, version);
    await this.tenant.db.cliente.update({
      where: { id },
      data: { acepta_contacto: false, actualizado_por: this.tenant.sesion.membresia_id },
    });
    await this.bitacora.registrar(
      { accion: 'actualizar', entidad_tipo: 'cliente_oposicion', entidad_id: id },
      auditoria,
    );
    return this.consultar(id);
  }
  async bloquear(id: string, version: number, auditoria: DatosAuditoria) {
    await this.acceso(true);
    const c = await this.cliente(id, version);
    if (c.bloqueado_en || c.anonimizado_en) return this.consultar(id);
    await this.tenant.db.cliente.update({
      where: { id },
      data: {
        bloqueado_en: new Date(),
        acepta_contacto: false,
        actualizado_por: this.tenant.sesion.membresia_id,
      },
    });
    await this.bitacora.registrar(
      { accion: 'actualizar', entidad_tipo: 'cliente_bloqueo', entidad_id: id },
      auditoria,
    );
    return this.consultar(id);
  }
  async revocarFinalidad(
    id: string,
    version: number,
    finalidad: ConsentimientoClienteEntrada['finalidad'],
    auditoria: DatosAuditoria,
  ) {
    await this.acceso(true);
    await this.cliente(id, version);
    const empresa_id = this.tenant.sesion.empresa_id;
    const cambios = await this.tenant.db.consentimiento.updateMany({
      where: {
        empresa_id,
        cliente_id: id,
        finalidad,
        otorgado: true,
        revocado_en: null,
        eliminado_en: null,
      },
      data: { revocado_en: new Date(), actualizado_por: this.tenant.sesion.membresia_id },
    });
    if (cambios.count || finalidad === 'comunicaciones') {
      await this.tenant.db.cliente.update({
        where: { id },
        data: {
          actualizado_por: this.tenant.sesion.membresia_id,
          ...(finalidad === 'comunicaciones' ? { acepta_contacto: false } : {}),
        },
      });
      await this.bitacora.registrar(
        { accion: 'actualizar', entidad_tipo: `cliente_revocacion_${finalidad}`, entidad_id: id },
        auditoria,
      );
    }
    return this.consultar(id);
  }
}
