import { Injectable, Logger } from '@nestjs/common';
import { idSchema } from 'shared';
import { PrismaService } from '../common/prisma.js';
import { ColaJobsService } from '../jobs/cola-jobs.service.js';
import { COLA_VENCER_COTIZACIONES } from './vencimiento-contrato.js';

@Injectable()
export class DespacharVencimientosService {
  private readonly logger = new Logger(DespacharVencimientosService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly colas: ColaJobsService,
  ) {}

  async despachar(instante = new Date()): Promise<number> {
    if (!Number.isFinite(instante.getTime())) throw new Error('El reloj de revisión no es válido.');
    // Esta lectura global solo alcanza la proyección técnica; no consulta empresas comerciales.
    const pendientes = await this.prisma.cliente.$queryRaw<Array<{ empresa_id: string }>>`
      SELECT empresa_id FROM nucleo_jobs.revision_cotizacion
      WHERE revisar_desde <= ${instante} ORDER BY revisar_desde,empresa_id LIMIT 50`;
    let publicadas = 0;
    for (const { empresa_id } of pendientes) {
      try {
        if (await this.publicar(empresa_id, instante)) publicadas++;
      } catch {
        // No registrar datos, errores SQL ni conexiones; la marca pendiente permite reintentar.
        this.logger.error('No se pudo programar una revisión de cotizaciones. Se reintentará.');
      }
    }
    return publicadas;
  }

  async publicar(empresaId: string, instante = new Date()): Promise<boolean> {
    const empresa_id = idSchema.parse(empresaId);
    if (!Number.isFinite(instante.getTime())) throw new Error('El reloj de revisión no es válido.');
    const cola = await this.colas.obtener();
    const { fromPrisma } = await import('pg-boss');
    return this.prisma.cliente.$transaction(
      async (db) => {
        await db.$queryRaw`SELECT set_config('app.empresa_id', ${empresa_id}, true)`;
        const marca = await db.$queryRaw<Array<{ empresa_id: string }>>`
        SELECT empresa_id FROM nucleo_jobs.revision_cotizacion
        WHERE empresa_id=${empresa_id}::uuid AND revisar_desde<=${instante}
        FOR UPDATE SKIP LOCKED`;
        if (!marca.length) return false;
        const empresa = await db.empresa.findFirst({
          where: { id: empresa_id },
          select: { estado: true, zona_horaria: true },
        });
        if (!empresa) return false;
        if (empresa.estado !== 'activa') {
          await db.$executeRaw`UPDATE nucleo_jobs.revision_cotizacion
          SET revisar_desde=${instante}::timestamptz + interval '1 day'
          WHERE empresa_id=${empresa_id}::uuid`;
          return false;
        }
        const id = await cola.send(
          COLA_VENCER_COTIZACIONES,
          { empresa_id },
          { db: fromPrisma(db) },
        );
        if (!id) throw new Error('No se pudo publicar la revisión de cotizaciones.');
        // La suma se hace en el calendario local: un día puede durar 23, 24 o 25 horas.
        await db.$executeRaw`UPDATE nucleo_jobs.revision_cotizacion
        SET ultima_publicacion=${instante},
          revisar_desde=(((${instante}::timestamptz AT TIME ZONE ${empresa.zona_horaria})::date + 1)::timestamp
            AT TIME ZONE ${empresa.zona_horaria})
        WHERE empresa_id=${empresa_id}::uuid`;
        await db.bitacoraAuditoria.create({
          data: {
            empresa_id,
            accion: 'consultar',
            entidad_tipo: 'cotizacion_vencimiento',
            usuario_id: null,
            creado_por: null,
          },
        });
        return true;
      },
      { maxWait: 5000, timeout: 15_000, isolationLevel: 'ReadCommitted' },
    );
  }
}
