import { Injectable } from '@nestjs/common';
import type { OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { conexionAplicacionSchema, type EntornoApi } from '../config/entorno.js';

/** Usa únicamente el rol de aplicación; las consultas y sus valores nunca se registran. */
export function opcionesConexionAplicacion(conexion: string): Record<string, unknown> {
  if (!conexionAplicacionSchema.safeParse(conexion).success) {
    throw new Error('Configura DATABASE_URL con el rol nucleo_app y una base de Núcleo.');
  }
  // Detrás del pooler de Supabase (puerto 6543, modo transacción) el pool del cliente
  // debe ser pequeño: Supavisor multiplexa las conexiones de servidor y agrandarlo solo
  // consume puertos. Sin nombres de sentencia preparada cada consulta viaja completa,
  // requisito del modo transacción, y el keep-alive evita conexiones muertas tras NAT.
  const remota = !['localhost', '127.0.0.1', '[::1]'].includes(new URL(conexion).hostname);
  return {
    max: 10,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 30_000,
    statement_timeout: 15_000,
    application_name: 'nucleo-api',
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    // El adaptador envía las fechas como texto UTC sin zona: sin TimeZone fija, la
    // sesión hereda la del sistema operativo y las interpreta en hora local (con el
    // desfase del servidor), desalineando creado_en contra now() de la base.
    options: '-c timezone=UTC',
    // Supabase exige TLS fuera de la red local; equivalente a sslmode=require.
    ...(remota ? { ssl: { rejectUnauthorized: false } } : {}),
  };
}

export function crearClientePrisma(conexion: string): PrismaClient {
  const adapter = new PrismaPg({
    connectionString: conexion,
    ...opcionesConexionAplicacion(conexion),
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
