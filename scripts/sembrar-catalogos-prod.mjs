import pg from 'pg';
import { sembrarCatalogos } from './db-seed.mjs';

async function ejecutar() {
  const url = process.env.DATABASE_MIGRATION_URL;
  if (!url) {
    console.error('ERROR: Falta definir $env:DATABASE_MIGRATION_URL');
    process.exit(1);
  }

  const cliente = new pg.Client({
    connectionString: url,
    connectionTimeoutMillis: 10000,
    statement_timeout: 60000,
  });

  try {
    console.log('Conectando a Supabase...');
    await cliente.connect();
    console.log('Sembrando planes, roles, permisos y avisos de privacidad...');
    await sembrarCatalogos(cliente);
    console.log('¡Catálogos sembrados exitosamente!');
  } finally {
    await cliente.end().catch(() => {});
  }
}

ejecutar().catch((err) => {
  console.error('Error al sembrar:', err);
  process.exit(1);
});
