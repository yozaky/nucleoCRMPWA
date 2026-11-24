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
    if (!(await this.vencio(db, empresaId, ahora))) return false;
    const [{ excede } = { excede: false }] = await db.$queryRaw<Array<{ excede: boolean }>>`
      SELECT EXISTS (
        SELECT 1 FROM public.excedentes_cupo_gratis(${empresaId}::uuid, ${ahora}::timestamptz)
        WHERE membresia_id = ${membresiaId}::uuid
      ) AS excede
    `;
    return excede;
  }

  /** Indica si tomó el bloqueo. La petición se procesa después de confirmar esa transacción. */
  async conciliar(db: Prisma.TransactionClient, empresaId: string): Promise<boolean> {
    const consulta = new Date();
    if (!(await this.vencio(db, empresaId, consulta))) return false;
    const excedentes = await db.$queryRaw<Array<{ membresia_id: string }>>`
      SELECT membresia_id FROM public.excedentes_cupo_gratis(${empresaId}::uuid, ${consulta}::timestamptz)
      LIMIT 1
    `;
    if (!excedentes.length) return false;
    await this.limites.bloquearEnTransaccion(db, empresaId);
    const ahora = new Date();
    if (await this.vencio(db, empresaId, ahora)) await this.aplicar(db, empresaId, ahora);
    return true;
  }

  async aplicar(db: Prisma.TransactionClient, empresaId: string, ahora: Date): Promise<void> {
    await db.$queryRaw`SELECT public.aplicar_cupo_gratis(${empresaId}::uuid, ${ahora}::timestamptz)`;
  }

  private async vencio(db: Prisma.TransactionClient, empresaId: string, ahora: Date) {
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
    return !!contrato && regresoAGratis(contrato, contrato.plan_clave, ahora);
  }
}
