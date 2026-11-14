// Reinicio completo de una base remota (por ejemplo Supabase): borra el esquema
// public, restaura los permisos estándar, aplica todas las migraciones con
// `prisma migrate deploy` y siembra los catálogos de sistema (planes, roles,
// permisos, impuestos y unidades). Destruye TODOS los datos de la base; no toca
// los esquemas internos de la plataforma (auth, storage, extensions, etc.).
//
// Uso:
//   node scripts/reiniciar-base-remota.mjs --url '<cadena>'           (plan, sin cambios)
//   node scripts/reiniciar-base-remota.mjs --url '<cadena>' --aplicar --confirmar REINICIAR
//   [--clave-app <contraseña>] [--clave-migrador <contraseña>] [--sin-limpieza]
//     --sin-limpieza omite el borrado de esquemas (cuando el SQL editor de la
//     plataforma ya hizo la limpieza y transfirió la propiedad al migrador);
//     aplica solo migraciones y catálogos.
//     Crea los roles nucleo_app/nucleo_migrador si faltan (imprescindible en un
//     proyecto Supabase recién creado: sin ellos la API no puede autenticarse ni
//     leer nada). Si faltan y no pasas la clave, imprime el SQL exacto a copiar.
//
// La cadena debe conectar con un rol capaz de crear extensiones (en Supabase,
// el usuario postgres o postgres.<ref> por el pooler de sesión en el puerto
// 5432; no el pooler de transacción del 6543). Nunca se imprime la cadena.
// Para una base local pasa además --local (se usa nucleo_dev/nucleo_test).
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import pg from 'pg';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import { sembrarCatalogos } from './db-seed.mjs';

const argumentos = process.argv.slice(2);
const bandera = (nombre) => {
  const indice = argumentos.indexOf(nombre);
  return indice >= 0 ? argumentos[indice + 1] : undefined;
};
const urlTexto = bandera('--url');
const aplicar = argumentos.includes('--aplicar');
const sinLimpieza = argumentos.includes('--sin-limpieza');
const indiceClaveApp = argumentos.indexOf('--clave-app');
const indiceClaveMigrador = argumentos.indexOf('--clave-migrador');
const claveApp = indiceClaveApp >= 0 ? argumentos[indiceClaveApp + 1] : undefined;
const claveMigrador = indiceClaveMigrador >= 0 ? argumentos[indiceClaveMigrador + 1] : undefined;
const confirmar = bandera('--confirmar');
const local = argumentos.includes('--local');

if (!urlTexto) {
  console.error('Falta --url con la cadena de conexión administrativa.');
  process.exit(1);
}
const url = new URL(urlTexto);
if (!local && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
  console.error('La cadena apunta a localhost: usa --local si de verdad es una base local.');
  process.exit(1);
}
if (aplicar && confirmar !== 'REINICIAR') {
  console.error('Para aplicar, añade --confirmar REINICIAR (borra todos los datos).');
  process.exit(1);
}

const cliente = new pg.Client({ connectionString: urlTexto, connectionTimeoutMillis: 10000 });
await cliente.connect();
const base = (await cliente.query('SELECT current_database() db')).rows[0]?.db;
const version = (await cliente.query('SELECT version() v')).rows[0]?.v?.slice(0, 40);
console.log(`Conectado a "${base}" — ${version}`);

const tablas = (
  await cliente.query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`,
  )
).rows.map((f) => f.table_name);
const esquemaCola = (
  await cliente.query("SELECT 1 FROM information_schema.schemata WHERE schema_name = 'nucleo_jobs'")
).rows.length;
console.log(
  `Tablas en public que se destruirán: ${tablas.length}${esquemaCola ? ' (y el esquema nucleo_jobs de pg-boss)' : ''}`,
);
for (const nombre of tablas) console.log(`  - ${nombre}`);
console.log('Los esquemas internos de la plataforma no se tocan.');

if (!aplicar) {
  console.log('Dry-run: sin cambios. Repite con --aplicar --confirmar REINICIAR.');
  await cliente.end();
  process.exit(0);
}

// 1. Borrar y recrear el esquema public con sus permisos estándar (requiere ser
//    dueño o superusuario; con --sin-limpieza el SQL editor ya hizo este paso).
if (!sinLimpieza) {
  await cliente.query('BEGIN');
  try {
    // public y nucleo_jobs (pg-boss) son los dos esquemas que crean las migraciones.
    await cliente.query('DROP SCHEMA IF EXISTS nucleo_jobs CASCADE');
    await cliente.query('DROP SCHEMA public CASCADE');
    await cliente.query('CREATE SCHEMA public');
    for (const rol of ['anon', 'authenticated', 'service_role', 'postgres']) {
      const existe = (await cliente.query('SELECT to_regrole($1) es', [rol])).rows[0]?.es;
      if (existe) await cliente.query(`GRANT ALL ON SCHEMA public TO ${rol}`);
    }
    for (const rol of ['nucleo_migrator', 'nucleo_app']) {
      const existe = (await cliente.query('SELECT to_regrole($1) es', [rol])).rows[0]?.es;
      const clave = rol === 'nucleo_app' ? claveApp : claveMigrador;
      if (!existe) {
        if (clave) {
          await cliente.query(
            `CREATE ROLE ${rol} LOGIN PASSWORD '${clave.replaceAll("'", "''")}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT`,
          );
          console.log(
            `Rol ${rol} creado (sesiones en UTC; su contraseña va en la URL de conexión).`,
          );
        } else {
          console.log(
            `El rol ${rol} no existe. Créalo antes de conectar la API con:\n` +
              `  CREATE ROLE ${rol} LOGIN PASSWORD '<contraseña>' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;\n` +
              `  ALTER ROLE ${rol} SET timezone TO 'UTC';\n` +
              `(o vuelve a ejecutar con --clave-${rol === 'nucleo_app' ? 'app' : 'migrador'} <contraseña>).`,
          );
          continue;
        }
      }
      // El migrador crea objetos; la API solo usa el esquema existente (como db-setup).
      await cliente.query(
        rol === 'nucleo_migrator'
          ? `GRANT USAGE, CREATE ON SCHEMA public TO nucleo_migrator`
          : `GRANT USAGE ON SCHEMA public TO nucleo_app`,
      );
      // El adaptador envía fechas UTC sin zona: el rol abre sesiones en UTC.
      await cliente.query(`ALTER ROLE ${rol} SET timezone TO 'UTC'`);
    }
    await cliente.query('COMMIT');
    console.log('Esquema public borrado y recreado.');
    await cliente.query('COMMIT');
    console.log('Esquema public borrado y recreado.');
  } catch (error) {
    await cliente.query('ROLLBACK');
    console.error('No se pudo borrar el esquema:', error.message);
    await cliente.end();
    process.exit(1);
  }
} else {
  console.log('Limpieza omitida (--sin-limpieza): el SQL editor ya preparó los esquemas y roles.');
}

// 1b. Con --sin-limpieza los roles ya existen; los derechos quedaron en el SQL.
//     El ALTER ROLE ajeno exige CREATEROLE: si el SQL editor ya lo aplicó, el
//     rechazo por permisos no es un error del procedimiento.
if (sinLimpieza) {
  await cliente.query(`GRANT USAGE ON SCHEMA public TO nucleo_app`);
  await cliente.query(`GRANT USAGE, CREATE ON SCHEMA public TO nucleo_migrator`);
  for (const rol of ['nucleo_app', 'nucleo_migrador']) {
    try {
      await cliente.query(`ALTER ROLE ${rol} SET timezone TO 'UTC'`);
    } catch (error) {
      console.log(
        `timezone de ${rol}: ya fijado por el SQL editor (${error.message.slice(0, 60)}).`,
      );
    }
  }
}

// 2. uuidv7() es nativa de PostgreSQL 18; en bases anteriores (Supabase usa 17)
//    se crea una función equivalente en public. Las migraciones la usan en los
//    DEFAULT de las llaves primarias y no funcionan sin ella.
const mayor = Number(
  (await cliente.query('SHOW server_version_num')).rows[0].server_version_num.slice(0, 2),
);
const tieneUuidv7 = (
  await cliente.query(
    `SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE p.proname = 'uuidv7' AND n.nspname = ANY(current_schemas(true)) LIMIT 1`,
  )
).rows.length;
if (mayor < 18 && !tieneUuidv7) {
  await cliente.query(`CREATE OR REPLACE FUNCTION public.uuidv7() RETURNS uuid
    LANGUAGE sql VOLATILE PARALLEL SAFE AS $fn$
      SELECT encode(
        set_byte(
          set_byte(bytes, 6, (get_byte(bytes, 6) & 15) | 112),
          8, (get_byte(bytes, 8) & 63) | 128
        ),
        'hex'
      )::uuid
      FROM (
        SELECT overlay(
          uuid_send(gen_random_uuid())
          placing substring(int8send((extract(epoch from clock_timestamp()) * 1000)::bigint) from 3)
          from 1 for 6
        ) AS bytes
      ) s;
    $fn$`);
  console.log(`PostgreSQL ${mayor}: creada la función uuidv7() de compatibilidad en public.`);
} else if (!tieneUuidv7) {
  console.log(`PostgreSQL ${mayor}: uuidv7() nativa disponible, sin función de compatibilidad.`);
}
await cliente.end();

// 3. Aplicar todas las migraciones con el CLI de Prisma (recrea extensiones, tablas y disparadores).
const carpetaApi = path.join(RAIZ_REPOSITORIO, 'apps', 'api');
const requireApi = createRequire(path.join(carpetaApi, 'package.json'));
const cli = requireApi.resolve('prisma/build/index.js');
const entorno = Object.fromEntries(
  Object.entries(process.env).filter(([nombre]) => !/^DATABASE_/i.test(nombre)),
);
const codigo = await new Promise((resolver) => {
  const proceso = spawn(
    process.execPath,
    [cli, 'migrate', 'deploy', '--schema', path.join(carpetaApi, 'prisma', 'schema.prisma')],
    {
      cwd: carpetaApi,
      env: { ...entorno, DATABASE_MIGRATION_URL: urlTexto, CHECKPOINT_DISABLE: '1' },
      stdio: ['ignore', 'inherit', 'inherit'],
    },
  );
  proceso.on('close', resolver);
});
if (codigo !== 0) {
  console.error('Las migraciones no se aplicaron; revisa la salida anterior.');
  process.exit(1);
}

// 4. Sembrar los catálogos de sistema con las mismas reglas de db-seed.
const sembrador = new pg.Client({
  connectionString: urlTexto,
  connectionTimeoutMillis: 10000,
  statement_timeout: 30_000,
});
await sembrador.connect();
try {
  await sembrador.query('BEGIN');
  await sembrarCatalogos(sembrador);
  await sembrador.query('COMMIT');
  console.log('Catálogos de sistema sembrados: planes, roles, permisos, impuestos y unidades.');

  // 5. Derechos de la aplicación sobre todo lo creado y para lo futuro (paridad
  //    con db-setup: 23 migraciones no conceden por sí solas a nucleo_app).
  await cliente.query(
    'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO nucleo_app',
  );
  await cliente.query('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO nucleo_app');
  const rolCreador = (await cliente.query('SELECT current_user u')).rows[0].u;
  const prefijo = rolCreador === 'nucleo_migrator' ? '' : 'FOR ROLE nucleo_migrator';
  await cliente.query(
    `ALTER DEFAULT PRIVILEGES ${prefijo ? prefijo + ' ' : ''}IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO nucleo_app`,
  );
  await cliente.query(
    `ALTER DEFAULT PRIVILEGES ${prefijo ? prefijo + ' ' : ''}IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO nucleo_app`,
  );
  console.log('Derechos de nucleo_app concedidos sobre tablas, secuencias y futuras creaciones.');
} catch (error) {
  await sembrador.query('ROLLBACK').catch(() => {});
  console.error('La siembra de catálogos falló:', error.message);
  process.exitCode = 1;
} finally {
  await sembrador.end();
}

console.log(
  'Siguientes pasos: registrar la cuenta del dueño desde la app y sembrar los datos demo con scripts/sembrar-demo-irving.mjs (DATABASE_MIGRATION_URL).',
);
