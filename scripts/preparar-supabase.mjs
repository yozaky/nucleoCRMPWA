import pg from 'pg';

async function principal() {
  const url = process.env.DATABASE_MIGRATION_URL;
  if (!url) {
    process.stderr.write('Falta la variable de entorno DATABASE_MIGRATION_URL.\n');
    process.exit(1);
  }

  const cliente = new pg.Client({
    connectionString: url,
    connectionTimeoutMillis: 10_000,
  });

  try {
    await cliente.connect();
    process.stdout.write('Conectado a PostgreSQL.\n');

    // 1. Rol nucleo_migrator
    const resMigrator = await cliente.query(
      "SELECT 1 FROM pg_roles WHERE rolname = 'nucleo_migrator'",
    );
    if (resMigrator.rowCount === 0) {
      process.stdout.write('Creando rol nucleo_migrator...\n');
      await cliente.query(
        "CREATE ROLE nucleo_migrator WITH LOGIN PASSWORD 'nucleo_migrator_pass' CREATEDB",
      );
    } else {
      process.stdout.write('Rol nucleo_migrator ya existe.\n');
    }

    // 2. Rol nucleo_app
    const resApp = await cliente.query("SELECT 1 FROM pg_roles WHERE rolname = 'nucleo_app'");
    if (resApp.rowCount === 0) {
      process.stdout.write('Creando rol nucleo_app...\n');
      await cliente.query(
        "CREATE ROLE nucleo_app WITH LOGIN PASSWORD 'nucleo_app_pass' NOSUPERUSER NOBYPASSRLS",
      );
    } else {
      process.stdout.write('Rol nucleo_app ya existe.\n');
    }

    // 3. Función uuidv7
    let tieneUuidv7 = false;
    try {
      await cliente.query('SELECT uuidv7()');
      tieneUuidv7 = true;
    } catch {
      tieneUuidv7 = false;
    }

    if (!tieneUuidv7) {
      process.stdout.write('Creando funcion uuidv7()...\n');
      await cliente.query(`
        CREATE OR REPLACE FUNCTION uuidv7() RETURNS uuid AS $$
        BEGIN
          RETURN gen_random_uuid();
        END;
        $$ LANGUAGE plpgsql VOLATILE;
      `);
    } else {
      process.stdout.write('Funcion uuidv7 ya existe.\n');
    }

    // 4. Extensiones
    for (const extension of ['citext', 'pg_trgm', 'unaccent']) {
      try {
        await cliente.query(`CREATE EXTENSION IF NOT EXISTS "${extension}" WITH SCHEMA public`);
        process.stdout.write(`Extension ${extension} lista.\n`);
      } catch (err) {
        const mensaje = err instanceof Error ? err.message : String(err);
        process.stdout.write(`Extension ${extension}: ${mensaje}\n`);
      }
    }

    // 5. Permisos de esquema
    await cliente.query('GRANT USAGE, CREATE ON SCHEMA public TO nucleo_migrator');
    await cliente.query('GRANT USAGE, CREATE ON SCHEMA public TO nucleo_app');
    process.stdout.write('Permisos de esquema configurados.\n');

    process.stdout.write('Base de datos preparada correctamente para migraciones.\n');
  } finally {
    await cliente.end().catch(() => {});
  }
}

principal().catch((error) => {
  const detalle = error instanceof Error ? error.message : String(error);
  process.stderr.write(`Error al preparar base de datos: ${detalle}\n`);
  process.exit(1);
});
