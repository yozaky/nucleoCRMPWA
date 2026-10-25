import { Injectable, Logger } from '@nestjs/common';
import { idSchema } from 'shared';
import { PrismaService } from '../common/prisma.js';
import { ColaJobsService } from '../jobs/cola-jobs.service.js';
import { COLA_RECORDATORIOS_COBRO } from './recordatorios-contrato.js';
@Injectable()
export class DespacharRecordatoriosService {
  private readonly logger = new Logger(DespacharRecordatoriosService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly colas: ColaJobsService,
  ) {}
  async despachar(instante = new Date()): Promise<number> {
    if (!Number.isFinite(instante.getTime())) throw new Error('El reloj de cobranza no es válido.');
    const filas = await this.prisma.cliente.$queryRaw<
      Array<{ empresa_id: string }>
    >`SELECT empresa_id FROM nucleo_jobs.agenda_cobranza WHERE revisar_desde<=${instante} ORDER BY revisar_desde,empresa_id LIMIT 50`;
    let publicadas = 0;
    for (const f of filas) {
      try {
        if (await this.publicar(f.empresa_id, instante)) publicadas++;
      } catch {
        this.logger.error('No se pudo programar un recordatorio de cobro. Se reintentará.');
      }
    }
    return publicadas;
  }
  async publicar(empresaId: string, instante = new Date()): Promise<boolean> {
    const empresa_id = idSchema.parse(empresaId);
    if (!Number.isFinite(instante.getTime())) throw new Error('El reloj de cobranza no es válido.');
    const cola = await this.colas.obtener(),
      { fromPrisma } = await import('pg-boss');
    return this.prisma.cliente.$transaction(
      async (db) => {
        await db.$queryRaw`SELECT set_config('app.empresa_id',${empresa_id},true)`;
        // El mismo orden que configuración: empresa antes de la marca técnica.
        const empresas = await db.$queryRaw<
          Array<{ id: string; estado: string }>
        >`SELECT id,estado FROM empresa WHERE id=${empresa_id}::uuid FOR SHARE`;
        const empresa = empresas[0];
        if (!empresa) return false;
        const marca = await db.$queryRaw<
          Array<{ empresa_id: string }>
        >`SELECT empresa_id FROM nucleo_jobs.agenda_cobranza WHERE empresa_id=${empresa_id}::uuid AND revisar_desde<=${instante} FOR UPDATE SKIP LOCKED`;
        if (!marca.length) return false;
        const relojes = await db.$queryRaw<
          Array<{ fecha: string; aviso: Date; proxima: Date }>
        >`SELECT
    to_char((${instante}::timestamptz AT TIME ZONE e.zona_horaria)::date,'YYYY-MM-DD') fecha,
    (((${instante}::timestamptz AT TIME ZONE e.zona_horaria)::date+c.hora_aviso) AT TIME ZONE e.zona_horaria) aviso,
    ((((${instante}::timestamptz AT TIME ZONE e.zona_horaria)::date+1)+c.hora_aviso) AT TIME ZONE e.zona_horaria) proxima
    FROM empresa e JOIN config_cobranza c ON c.empresa_id=e.id WHERE e.id=${empresa_id}::uuid`;
        const reloj = relojes[0];
        if (!reloj) return false;
        if (empresa.estado !== 'activa' || instante < reloj.aviso) {
          const siguiente = empresa.estado !== 'activa' ? reloj.proxima : reloj.aviso;
          await db.$executeRaw`UPDATE nucleo_jobs.agenda_cobranza SET revisar_desde=${siguiente} WHERE empresa_id=${empresa_id}::uuid`;
          return false;
        }
        const id = await cola.send(
          COLA_RECORDATORIOS_COBRO,
          { empresa_id, fecha: reloj.fecha },
          { db: fromPrisma(db) },
        );
        if (!id) throw new Error('No se pudo publicar el recordatorio de cobro.');
        await db.$executeRaw`UPDATE nucleo_jobs.agenda_cobranza SET revisar_desde=${reloj.proxima},ultima_publicacion=${instante} WHERE empresa_id=${empresa_id}::uuid`;
        await db.bitacoraAuditoria.create({
          data: {
            empresa_id,
            accion: 'consultar',
            entidad_tipo: 'cobranza_programacion',
            usuario_id: null,
            creado_por: null,
          },
        });
        return true;
      },
      { maxWait: 5000, timeout: 15000, isolationLevel: 'ReadCommitted' },
    );
  }
}
