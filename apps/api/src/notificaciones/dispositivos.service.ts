import { Injectable, UnauthorizedException } from '@nestjs/common';
import { dispositivoPublicoSchema, pushEstadoSchema, type PushRegistrar } from 'shared';
import type { z } from 'zod';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
@Injectable()
export class DispositivosService {
  constructor(private readonly tenant: TenantContext) {}
  private async propio(id: string) {
    const { usuario_id } = this.tenant.sesion;
    const filas = await this.tenant.db.$queryRaw<
      Array<{ id: string; plataforma: string; nombre: string | null }>
    >`
   SELECT id,plataforma,nombre FROM dispositivo WHERE id=${id}::uuid AND usuario_id=${usuario_id}::uuid FOR UPDATE`;
    if (!filas[0])
      throw new ProblemException(404, 'NO_ENCONTRADO', 'No se encontró el dispositivo.');
    return filas[0];
  }
  async registrar(e: z.infer<typeof dispositivoPublicoSchema>, sesionId: string | undefined) {
    if (!sesionId) throw new UnauthorizedException();
    const { usuario_id, empresa_id } = this.tenant.sesion,
      db = this.tenant.db;
    await db.dispositivo.createMany({ data: { ...e, usuario_id }, skipDuplicates: true });
    const d = await this.propio(e.id);
    if (d.plataforma !== e.plataforma)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'El dispositivo ya tiene otra plataforma.',
      );
    const r = await db.sesion.updateMany({
      where: {
        id: sesionId,
        usuario_id,
        empresa_id,
        revocada_en: null,
        usada_en: null,
        expira_en: { gt: new Date() },
      },
      data: { dispositivo_id: e.id },
    });
    if (!r.count) throw new UnauthorizedException();
    return dispositivoPublicoSchema.parse(d);
  }
  async estado(id: string) {
    await this.propio(id);
    const p = await this.tenant.db.pushSuscripcion.findFirst({
      where: { dispositivo_id: id, activa: true },
      select: { tipo: true },
    });
    return pushEstadoSchema.parse({ activa: !!p, tipo: p?.tipo ?? null });
  }
  async activar(id: string, e: PushRegistrar) {
    const d = await this.propio(id),
      db = this.tenant.db;
    if ((e.tipo === 'webpush') !== (d.plataforma === 'web'))
      throw new ProblemException(
        400,
        'VALIDACION',
        'La suscripción no corresponde a la plataforma.',
      );
    const endpoint = e.tipo === 'webpush' ? e.endpoint : e.token;
    await db.$queryRaw`SELECT 1::int AS bloqueo FROM pg_advisory_xact_lock(hashtext(${endpoint}))`;
    const anterior = await db.pushSuscripcion.findFirst({
      where: { endpoint_o_token: endpoint, tipo: e.tipo, activa: true },
      include: { dispositivo: true },
    });
    if (anterior && anterior.dispositivo.usuario_id !== this.tenant.sesion.usuario_id)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'La suscripción pertenece a otra cuenta. Desactívala en el navegador y vuelve a intentar.',
      );
    if (anterior?.dispositivo_id === id) {
      const claves = anterior.claves;
      if (
        e.tipo === 'fcm' ||
        (claves &&
          typeof claves === 'object' &&
          !Array.isArray(claves) &&
          claves['p256dh'] === e.claves.p256dh &&
          claves['auth'] === e.claves.auth)
      )
        return pushEstadoSchema.parse({ activa: true, tipo: e.tipo });
    }
    await db.pushSuscripcion.updateMany({
      where: {
        OR: [{ dispositivo_id: id, tipo: e.tipo }, ...(anterior ? [{ id: anterior.id }] : [])],
        activa: true,
      },
      data: { activa: false },
    });
    await db.pushSuscripcion.create({
      data: {
        dispositivo_id: id,
        tipo: e.tipo,
        endpoint_o_token: endpoint,
        ...(e.tipo === 'webpush' ? { claves: e.claves } : {}),
      },
    });
    return pushEstadoSchema.parse({ activa: true, tipo: e.tipo });
  }
  async retirar(id: string) {
    await this.propio(id);
    await this.tenant.db.pushSuscripcion.updateMany({
      where: { dispositivo_id: id, activa: true },
      data: { activa: false },
    });
    return pushEstadoSchema.parse({ activa: false, tipo: null });
  }
}
