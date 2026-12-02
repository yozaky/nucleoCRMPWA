import { Injectable } from '@nestjs/common';
import type { OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import type { Prisma } from '../generated/prisma/client.js';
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
    // Sin parámetros de arranque: Supavisor en modo transacción (puerto 6543) los
    // rechaza y derriba toda consulta (P2039). La zona horaria se fija dentro de
    // cada transacción con fijarSesionUtc() y por rol en db-setup/reinicio.
    // Supabase exige TLS fuera de la red local; equivalente a sslmode=require.
    ...(remota ? { ssl: { rejectUnauthorized: false } } : {}),
  };
}

export function crearClientePrisma(conexion: string, tiempoRespuestaMs?: number): PrismaClient {
  const adapter = new PrismaPg({
    connectionString: conexion,
    ...opcionesConexionAplicacion(conexion),
    query_timeout: tiempoRespuestaMs,
  });
  return new PrismaClient({ adapter, log: [], errorFormat: 'minimal' });
}

/**
 * El adaptador envía las fechas como texto UTC sin zona: sin TimeZone fija, la
 * sesión las interpreta en la zona del sistema operativo y las almacena con el
 * desfase del servidor (rompe los CHECK de fechas contra now() de la base).
 * Debe llamarse como primera instrucción de cada transacción: SET LOCAL es
 * transitorio, compatible con poolers de transacción y no contamina conexiones.
 */
export async function fijarSesionUtc(db: Prisma.TransactionClient): Promise<void> {
  await db.$queryRaw`SET LOCAL timezone = 'UTC'`;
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
