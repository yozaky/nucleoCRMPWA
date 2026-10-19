import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { PgBoss } from 'pg-boss';
import { idSchema } from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { conexionAplicacionSchema, type EntornoApi } from '../config/entorno.js';

export const ESQUEMA_JOBS = 'nucleo_jobs';
export const COLA_VALIDAR_IMPORTACION = 'importaciones_validar';

@Injectable()
export class ColaJobsService implements OnModuleDestroy {
  private inicio: Promise<PgBoss> | undefined;
  private readonly logger = new Logger(ColaJobsService.name);

  constructor(
    private readonly entorno: ConfigService<EntornoApi, true>,
    private readonly tenant: TenantContext,
  ) {}

  obtener(supervisar = false): Promise<PgBoss> {
    this.inicio ??= this.iniciar(supervisar).catch(() => {
      this.inicio = undefined;
      throw new Error('No se pudo abrir la cola de trabajos. Revisa sus migraciones y conexión.');
    });
    return this.inicio;
  }

  private async iniciar(supervisar: boolean): Promise<PgBoss> {
    const conexion = this.entorno.get('DATABASE_URL', { infer: true });
    if (!conexion || !conexionAplicacionSchema.safeParse(conexion).success)
      throw new Error('La cola requiere la conexión del rol de aplicación.');
    const { PgBoss } = await import('pg-boss');
    const cola = new PgBoss({
      connectionString: conexion,
      schema: ESQUEMA_JOBS,
      migrate: false,
      supervise: supervisar,
      superviseIntervalSeconds: 30,
      reindex: false,
      monitorVacuum: false,
      schedule: false,
      registerInstance: false,
      max: 2,
      connectionTimeoutMillis: 5000,
      application_name: 'nucleo-jobs',
    });
    cola.on('error', () => this.logger.error('Falló una operación de la cola de trabajos.'));
    cola.on('warning', () => this.logger.warn('La cola de trabajos requiere revisión.'));
    try {
      await cola.start();
      return cola;
    } catch {
      await cola.stop({ graceful: false }).catch(() => undefined);
      throw new Error('La cola no está disponible.');
    }
  }

  async publicarValidacion(importacionId: string): Promise<void> {
    const importacion_id = idSchema.parse(importacionId);
    const empresa_id = this.tenant.sesion.empresa_id;
    const db = this.tenant.db;
    const cola = await this.obtener();
    const { fromPrisma } = await import('pg-boss');
    const id = await cola.send(
      COLA_VALIDAR_IMPORTACION,
      { empresa_id, importacion_id },
      {
        id: importacion_id,
        db: fromPrisma(db),
      },
    );
    if (!id) throw new Error('No se pudo registrar el trabajo de validación.');
  }

  async onModuleDestroy(): Promise<void> {
    const cola = await this.inicio?.catch(() => undefined);
    await cola?.stop({ timeout: 5000 });
  }
}
