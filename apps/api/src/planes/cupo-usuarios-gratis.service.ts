import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { LimitesService } from './limites.service.js';
import { regresoAGratis } from './derechos.js';

@Injectable()
export class CupoUsuariosGratisService {
  constructor(private readonly limites: LimitesService) {}

  async excede(
    db: Prisma.TransactionClient,
    empresaId: string,
    membresiaId: string,
    ahora: Date,
  ): Promise<boolean> {
    const excedentes = await this.excedentes(db, empresaId, ahora);
    return excedentes.some((membresia) => membresia.id === membresiaId);
  }

  /** Indica si tomó el bloqueo. La petición se procesa después de confirmar esa transacción. */
  async conciliar(db: Prisma.TransactionClient, empresaId: string): Promise<boolean> {
    if (!(await this.excedentes(db, empresaId, new Date())).length) return false;
    await this.limites.bloquearEnTransaccion(db, empresaId);
    const ahora = new Date();
    const excedentes = await this.excedentes(db, empresaId, ahora);
    if (excedentes.length) {
      await db.membresia.updateMany({
        where: { empresa_id: empresaId, id: { in: excedentes.map(({ id }) => id) } },
        data: { estado: 'suspendida', actualizado_por: null },
      });
      await db.sesion.updateMany({
        where: {
          empresa_id: empresaId,
          usuario_id: { in: excedentes.map(({ usuario_id }) => usuario_id) },
          revocada_en: null,
        },
        data: { revocada_en: ahora },
      });
      await db.bitacoraAuditoria.createMany({
        data: excedentes.map(({ id }) => ({
          empresa_id: empresaId,
          accion: 'actualizar',
          entidad_tipo: 'membresia',
          entidad_id: id,
          cambios: { estado_anterior: 'activa', estado_nuevo: 'suspendida', motivo: 'cupo_gratis' },
          ocurrio_en: ahora,
        })),
      });
    }
    return true;
  }

  private async excedentes(db: Prisma.TransactionClient, empresaId: string, ahora: Date) {
    const [contrato] = await db.$queryRaw<
      Array<Parameters<typeof regresoAGratis>[0] & { plan_clave: string }>
    >`
      SELECT s.estado, s.periodo_actual_fin, s.gracia_hasta, s.cancelar_al_final, p.clave AS plan_clave
      FROM suscripcion s JOIN plan p ON p.id = s.plan_id
      JOIN empresa e ON e.id = s.empresa_id
      WHERE s.empresa_id = ${empresaId}::uuid AND e.estado = 'activa'
        AND s.eliminado_en IS NULL AND s.inicio_en <= ${ahora}::timestamptz
      ORDER BY s.inicio_en DESC, s.creado_en DESC, s.id DESC LIMIT 1
    `;
    if (!contrato || !regresoAGratis(contrato, contrato.plan_clave, ahora)) return [];
    const cupo = await db.planLimite.findFirstOrThrow({
      where: { limite_clave: 'usuarios', plan: { is: { clave: 'gratis' } } },
      select: { valor: true },
    });
    if (cupo.valor === null) return [];
    const miembros = await db.membresia.findMany({
      where: {
        empresa_id: empresaId,
        estado: 'activa',
        eliminado_en: null,
        desde: { lte: ahora },
        OR: [{ hasta: null }, { hasta: { gt: ahora } }],
      },
      select: {
        id: true,
        usuario_id: true,
        rol: { select: { clave: true } },
        usuario: { select: { estado: true, correo_verificado_en: true } },
      },
      orderBy: [{ creado_en: 'asc' }, { id: 'asc' }],
    });
    // Sin un Dueño que pueda iniciar sesión, se conserva el equipo para recuperación.
    const dueno = miembros.find(
      (m) =>
        m.rol.clave === 'dueno' &&
        m.usuario.estado === 'activo' &&
        m.usuario.correo_verificado_en !== null,
    );
    if (!dueno) return [];
    return miembros.filter((m) => m.id !== dueno.id).slice(Math.max(0, cupo.valor - 1));
  }
}
