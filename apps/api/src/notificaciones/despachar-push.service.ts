import { Injectable } from '@nestjs/common';
import { idSchema } from 'shared';
import { PrismaService } from '../common/prisma.js';
import { ColaJobsService } from '../jobs/cola-jobs.service.js';
import { TransportePush } from './transporte-push.js';
@Injectable()
export class DespacharPushService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly colas: ColaJobsService,
    private readonly transporte: TransportePush,
  ) {}
  async despachar() {
    if (!this.transporte.disponible('webpush') && !this.transporte.disponible('fcm')) return 0;
    const filas = await this.prisma.cliente.$queryRaw<
      Array<{ empresa_id: string }>
    >`SELECT empresa_id FROM nucleo_jobs.agenda_push WHERE revisar_desde<=clock_timestamp() ORDER BY revisar_desde,empresa_id LIMIT 50`;
    let total = 0;
    for (const f of filas) if (await this.publicar(f.empresa_id)) total++;
    return total;
  }
  async publicar(empresaId: string) {
    const empresa_id = idSchema.parse(empresaId),
      cola = await this.colas.obtener(),
      { fromPrisma } = await import('pg-boss');
    return this.prisma.cliente.$transaction(async (db) => {
      await db.$queryRaw`SELECT set_config('app.empresa_id',${empresa_id},true)`;
      const filas = await db.$queryRaw<
        Array<{ empresa_id: string }>
      >`SELECT empresa_id FROM nucleo_jobs.agenda_push WHERE empresa_id=${empresa_id}::uuid AND revisar_desde<=clock_timestamp() FOR UPDATE SKIP LOCKED`;
      if (!filas.length) return false;
      const id = await cola.send('notificaciones_push', { empresa_id }, { db: fromPrisma(db) });
      if (!id) throw new Error('No se pudo publicar el aviso.');
      await db.$executeRaw`UPDATE nucleo_jobs.agenda_push SET revisar_desde='infinity',ultima_publicacion=clock_timestamp() WHERE empresa_id=${empresa_id}::uuid`;
      await db.bitacoraAuditoria.create({
        data: { empresa_id, accion: 'consultar', entidad_tipo: 'notificaciones_programacion' },
      });
      return true;
    });
  }
}
