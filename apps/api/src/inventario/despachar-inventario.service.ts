import { Injectable, Logger } from '@nestjs/common';
import { idSchema } from 'shared';
import { PrismaService } from '../common/prisma.js';
import { ColaJobsService } from '../jobs/cola-jobs.service.js';
import { COLA_VERIFICAR_INVENTARIO } from './inventario-verificacion-contrato.js';
@Injectable()
export class DespacharInventarioService {
  private readonly logger = new Logger(DespacharInventarioService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly colas: ColaJobsService,
  ) {}
  async despachar(instante = new Date()): Promise<number> {
    if (!Number.isFinite(instante.getTime())) throw new Error('El reloj de revisión no es válido.');
    const pendientes = await this.prisma.cliente.$queryRaw<
      { empresa_id: string }[]
    >`SELECT empresa_id FROM nucleo_jobs.revision_inventario WHERE revisar_desde<=${instante} ORDER BY revisar_desde,empresa_id LIMIT 50`;
    let publicadas = 0;
    for (const { empresa_id } of pendientes) {
      try {
        if (await this.publicar(empresa_id, instante)) publicadas++;
      } catch {
        this.logger.error('No se pudo programar una verificación de inventario. Se reintentará.');
      }
    }
    return publicadas;
  }
  async publicar(empresaId: string, instante = new Date()): Promise<boolean> {
    const empresa_id = idSchema.parse(empresaId).toLowerCase();
    if (!Number.isFinite(instante.getTime())) throw new Error('El reloj de revisión no es válido.');
    const cola = await this.colas.obtener(),
      { fromPrisma } = await import('pg-boss');
    return this.prisma.cliente.$transaction(
      async (db) => {
        await db.$queryRaw`SELECT set_config('app.empresa_id',${empresa_id},true)`;
        // Empresa antes de la agenda, como el disparador que cambia su zona o estado.
        const empresas = await db.$queryRaw<
          { id: string; zona_horaria: string; estado: string }[]
        >`SELECT id,zona_horaria,estado FROM empresa WHERE id=${empresa_id}::uuid FOR SHARE`;
        const empresa = empresas[0];
        if (!empresa) return false;
        const marca = await db.$queryRaw<
          { empresa_id: string }[]
        >`SELECT empresa_id FROM nucleo_jobs.revision_inventario WHERE empresa_id=${empresa_id}::uuid AND revisar_desde<=${instante} FOR UPDATE SKIP LOCKED`;
        if (!marca.length) return false;
        if (empresa.estado !== 'activa') {
          await db.$executeRaw`UPDATE nucleo_jobs.revision_inventario SET revisar_desde=${instante}::timestamptz+interval '1 day' WHERE empresa_id=${empresa_id}::uuid`;
          return false;
        }
        const id = await cola.send(
          COLA_VERIFICAR_INVENTARIO,
          { empresa_id },
          { db: fromPrisma(db) },
        );
        if (!id) throw new Error('No se pudo publicar la verificación de inventario.');
        await db.$executeRaw`UPDATE nucleo_jobs.revision_inventario SET ultima_publicacion=${instante},
     revisar_desde=(
       ((${instante}::timestamptz AT TIME ZONE ${empresa.zona_horaria})::date +
        CASE WHEN (${instante}::timestamptz AT TIME ZONE ${empresa.zona_horaria})::time<time '03:00' THEN 0 ELSE 1 END)+time '03:00'
     ) AT TIME ZONE ${empresa.zona_horaria} WHERE empresa_id=${empresa_id}::uuid`;
        await db.bitacoraAuditoria.create({
          data: {
            empresa_id,
            accion: 'consultar',
            entidad_tipo: 'inventario_programacion',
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
