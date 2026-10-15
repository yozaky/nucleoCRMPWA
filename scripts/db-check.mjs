import pg from 'pg';
import { BASES_PERMITIDAS, cargarEntornoLocal, validarUrlLocal } from './db-local.mjs';

async function main() {
  const valores = await cargarEntornoLocal();
  for (const base of BASES_PERMITIDAS) {
    for (const rol of /** @type {const} */ (['nucleo_migrator', 'nucleo_app'])) {
      const variable = rol === 'nucleo_app' ? 'DATABASE_URL' : 'DATABASE_MIGRATION_URL';
      const url = validarUrlLocal(valores[variable], rol, 'nucleo_dev');
      url.pathname = `/${base}`;
      const cliente = new pg.Client({
        connectionString: url.href,
        connectionTimeoutMillis: 5_000,
      });
      try {
        await cliente.connect();
        const { rows } = await cliente.query(`SELECT current_user AS rol,
          current_setting('server_version_num')::int AS version,
          uuidv7()::text AS uuid,
          (SELECT rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication FROM pg_roles WHERE rolname = current_user) AS privilegiado,
          (SELECT count(*)::int FROM pg_auth_members WHERE member = (SELECT oid FROM pg_roles WHERE rolname = current_user)) AS membresias,
          (SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = current_database()) AS propietario,
          has_schema_privilege(current_user, 'public', 'CREATE') AS crea,
          (SELECT count(*)::int FROM pg_extension WHERE extname IN ('citext', 'pg_trgm', 'unaccent')) AS extensiones`);
        const fila = rows[0];
        if (
          !fila ||
          fila.rol !== rol ||
          fila.version < 180000 ||
          fila.version >= 190000 ||
          fila.privilegiado ||
          fila.membresias !== 0 ||
          fila.propietario !== 'nucleo_migrator' ||
          fila.extensiones !== 3 ||
          !/^[a-f\d]{8}-[a-f\d]{4}-7[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(fila.uuid)
        ) {
          throw new Error('No se cumplen las condiciones de la base local.');
        }
        if (rol === 'nucleo_app' && fila.crea)
          throw new Error('El rol de la API no debe crear tablas.');
        if (rol === 'nucleo_migrator' && !fila.crea)
          throw new Error('El migrador debe poder crear tablas.');
        console.log(`OK: ${base}, ${rol}, PostgreSQL 18, extensiones y uuidv7.`);
      } finally {
        await cliente.end();
      }
    }
  }
}

try {
  await main();
} catch {
  console.error(
    'Falló la verificación local. Revisa .env, el servicio PostgreSQL y ejecuta pnpm db:setup. No se muestran credenciales.',
  );
  process.exitCode = 1;
}
