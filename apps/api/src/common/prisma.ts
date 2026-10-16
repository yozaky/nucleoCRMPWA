import { Injectable } from '@nestjs/common';
import type { OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { conexionAplicacionSchema, type EntornoApi } from '../config/entorno.js';

/** Usa únicamente el rol de aplicación; las consultas y sus valores nunca se registran. */
export function crearClientePrisma(conexion: string): PrismaClient {
  if (!conexionAplicacionSchema.safeParse(conexion).success) {
    throw new Error('Configura DATABASE_URL con el rol nucleo_app y una base de Núcleo.');
  }
  const adapter = new PrismaPg({
    connectionString: conexion,
    max: 10,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30_000,
    statement_timeout: 15_000,
    application_name: 'nucleo-api',
  });
  return new PrismaClient({ adapter, log: [], errorFormat: 'minimal' });
}

@Injectable()
export class PrismaService implements OnModuleDestroy {
  private instancia: PrismaClient | undefined;

  constructor(private readonly entorno: ConfigService<EntornoApi, true>) {}

  // El health del proceso y el worker sin trabajos no necesitan abrir un pool.
  get cliente(): PrismaClient {
    if (!this.instancia) {
      const conexion = this.entorno.get('DATABASE_URL', { infer: true });
      if (!conexion) throw new Error('Falta DATABASE_URL para acceder a los datos.');
      this.instancia = crearClientePrisma(conexion);
    }
    return this.instancia;
  }

  async onModuleDestroy(): Promise<void> {
    await this.instancia?.$disconnect();
    this.instancia = undefined;
  }
}
