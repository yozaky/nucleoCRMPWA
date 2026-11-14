import { randomBytes, randomUUID } from 'node:crypto';
import { open, readFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import pg from 'pg';
import {
  BASES_PERMITIDAS,
  ErrorConfiguracionLocal,
  RAIZ_REPOSITORIO,
  RUTA_ENTORNO,
  cargarEntornoLocal,
  leerArchivoEntorno,
  validarUrlLocal,
} from './db-local.mjs';

/** @typedef {'nucleo_migrator' | 'nucleo_app'} RolAplicacion */
/** @typedef {{ rolname: RolAplicacion, rolsuper: boolean, rolcreatedb: boolean, rolcreaterole: boolean, rolreplication: boolean, rolbypassrls: boolean, rolcanlogin: boolean, membresias: number }} RolExistente */
/** @typedef {{ datname: string, dueno: string, datistemplate: boolean, datallowconn: boolean }} BaseExistente */
const roles = /** @type {const} */ (['nucleo_migrator', 'nucleo_app']);
const rutaBloqueo = path.join(RAIZ_REPOSITORIO, '.env.nucleo-setup.lock');

/** @param {URL} url */
function nuevoCliente(url) {
  return new pg.Client({
    connectionString: url.toString(),
    connectionTimeoutMillis: 5_000,
    statement_timeout: 30_000,
    query_timeout: 35_000,
    application_name: 'nucleo-db-setup',
  });
}

/** @param {string} valor */
function literalSql(valor) {
  return `E'${valor.replaceAll('\\', '\\\\').replaceAll("'", "''")}'`;
}

/**
 * Guarda antes de crear roles para poder retomar tras un fallo de conexión.
 * El reemplazo atómico conserva el archivo anterior si no termina la escritura.
 * @param {Record<string, string>} valores
 * @returns {Promise<void>}
 */
async function guardarEntorno(valores) {
  const plantilla = parseEnv(await readFile(path.join(RAIZ_REPOSITORIO, '.env.example'), 'utf8'));
  let contenido = await leerArchivoEntorno();
  const existentes = parseEnv(contenido);
  for (const [nombre, valor] of Object.entries({ ...plantilla, ...valores })) {
    if (!/^[A-Z][A-Z0-9_]*$/.test(nombre)) continue;
    // No reescribir valores existentes: pueden incluir bloques multilínea o comentarios.
    if (existentes[nombre]) continue;
    const linea = `${nombre}=${JSON.stringify(valor)}`;
    const patron = new RegExp(`^(?:export[ \\t]+)?${nombre}[ \\t]*=.*$`, 'm');
    if (patron.test(contenido)) contenido = contenido.replace(patron, () => linea);
    else contenido += `${contenido.endsWith('\n') || contenido.length === 0 ? '' : '\n'}${linea}\n`;
  }
  const temporal = `${RUTA_ENTORNO}.tmp-${randomUUID()}`;
  const archivo = await open(temporal, 'wx', 0o600);
  try {
    await archivo.writeFile(contenido.replaceAll('\r\n', '\n'), 'utf8');
    await archivo.sync();
  } finally {
    await archivo.close();
  }
  try {
    await rename(temporal, RUTA_ENTORNO);
  } catch {
    // El temporal ignorado conserva las credenciales por si se requiere recuperarlas.
    throw new ErrorConfiguracionLocal(
      'No se pudo reemplazar .env; conserva el archivo .env.tmp generado y revisa los permisos antes de retomar.',
    );
  }
}

/** @param {pg.Client} admin */
async function revisarObjetosExistentes(admin) {
  /** @type {{ rows: RolExistente[] }} */
  const resultadoRoles = await admin.query(
    `
    SELECT r.rolname, r.rolsuper, r.rolcreatedb, r.rolcreaterole,
      r.rolreplication, r.rolbypassrls, r.rolcanlogin,
      (SELECT count(*)::int FROM pg_auth_members m
       WHERE m.member = r.oid OR m.roleid = r.oid) AS membresias
    FROM pg_roles r WHERE r.rolname = ANY($1::text[])
  `,
    [roles],
  );
  for (const rol of resultadoRoles.rows) {
    if (
      rol.rolsuper ||
      rol.rolcreatedb ||
      rol.rolcreaterole ||
      rol.rolreplication ||
      rol.rolbypassrls ||
      !rol.rolcanlogin ||
      rol.membresias > 0
    ) {
      throw new ErrorConfiguracionLocal(
        'Un rol de Núcleo existente tiene privilegios o membresías incompatibles. No se modificaron sus permisos ni su contraseña.',
      );
    }
  }
  /** @type {{ rows: BaseExistente[] }} */
  const resultadoBases = await admin.query(
    `
    SELECT d.datname, pg_get_userbyid(d.datdba) AS dueno,
      d.datistemplate, d.datallowconn
    FROM pg_database d WHERE d.datname = ANY($1::text[])
  `,
    [BASES_PERMITIDAS],
  );
  for (const base of resultadoBases.rows) {
    if (base.dueno !== 'nucleo_migrator' || base.datistemplate || !base.datallowconn) {
      throw new ErrorConfiguracionLocal(
        'Una base de Núcleo existente tiene otro dueño o configuración incompatible. No se cambiará su dueño ni se borrará.',
      );
    }
  }
  return {
    existentes: new Set(resultadoRoles.rows.map((rol) => rol.rolname)),
    bases: new Set(resultadoBases.rows.map((base) => base.datname)),
  };
}

/**
 * @param {URL} adminUrl
 * @param {'nucleo_dev' | 'nucleo_test'} base
 */
async function configurarBase(adminUrl, base) {
  const url = new URL(adminUrl);
  url.pathname = `/${base}`;
  const cliente = nuevoCliente(validarUrlLocal(url.toString(), 'postgres', base));
  try {
    await cliente.connect();
    await cliente.query('BEGIN');
    /** @type {{ rows: { cantidad: number }[] }} */
    const propiedad = await cliente.query(`
      SELECT count(*)::int AS cantidad FROM (
        SELECT relowner AS propietario FROM pg_class
        UNION ALL SELECT nspowner FROM pg_namespace
      ) objetos WHERE propietario = (SELECT oid FROM pg_roles WHERE rolname = 'nucleo_app')
    `);
    if (propiedad.rows[0]?.cantidad !== 0) {
      throw new ErrorConfiguracionLocal(
        'El rol de aplicación es dueño de objetos existentes; revisa las migraciones antes de volver a ejecutar la preparación.',
      );
    }
    for (const extension of ['citext', 'pg_trgm', 'unaccent']) {
      await cliente.query(`CREATE EXTENSION IF NOT EXISTS "${extension}" WITH SCHEMA public`);
    }
    // Todos los identificadores interpolados proceden de listas cerradas locales.
    await cliente.query(`REVOKE ALL ON DATABASE "${base}" FROM PUBLIC`);
    await cliente.query(`REVOKE ALL ON DATABASE "${base}" FROM nucleo_app`);
    await cliente.query(`GRANT CONNECT ON DATABASE "${base}" TO nucleo_app`);
    // El adaptador envía fechas UTC sin zona: el rol abre sesiones en UTC para
    // que la base no las interprete en la zona del sistema operativo.
    await cliente.query(`ALTER ROLE nucleo_app SET timezone TO 'UTC'`);
    await cliente.query('ALTER SCHEMA public OWNER TO nucleo_migrator');
    await cliente.query('REVOKE ALL ON SCHEMA public FROM PUBLIC');
    await cliente.query('REVOKE ALL ON SCHEMA public FROM nucleo_app');
    await cliente.query('GRANT USAGE ON SCHEMA public TO nucleo_app');
    await cliente.query('GRANT USAGE, CREATE ON SCHEMA public TO nucleo_migrator');
    await cliente.query(
      'ALTER DEFAULT PRIVILEGES FOR ROLE nucleo_migrator REVOKE ALL ON TABLES FROM PUBLIC',
    );
    await cliente.query(
      'ALTER DEFAULT PRIVILEGES FOR ROLE nucleo_migrator IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC',
    );
    await cliente.query(
      'ALTER DEFAULT PRIVILEGES FOR ROLE nucleo_migrator REVOKE ALL ON TABLES FROM nucleo_app',
    );
    await cliente.query(
      'ALTER DEFAULT PRIVILEGES FOR ROLE nucleo_migrator IN SCHEMA public REVOKE ALL ON TABLES FROM nucleo_app',
    );
    await cliente.query(
      'ALTER DEFAULT PRIVILEGES FOR ROLE nucleo_migrator IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO nucleo_app',
    );
    await cliente.query(
      'ALTER DEFAULT PRIVILEGES FOR ROLE nucleo_migrator IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO nucleo_app',
    );
    // La revocación global es necesaria: los permisos globales no se revocan por esquema.
    await cliente.query(
      'ALTER DEFAULT PRIVILEGES FOR ROLE nucleo_migrator REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC',
    );
    await cliente.query(
      'ALTER DEFAULT PRIVILEGES FOR ROLE nucleo_migrator IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO nucleo_app',
    );
    await cliente.query(
      'ALTER DEFAULT PRIVILEGES FOR ROLE nucleo_migrator REVOKE USAGE ON TYPES FROM PUBLIC',
    );
    await cliente.query(
      'ALTER DEFAULT PRIVILEGES FOR ROLE nucleo_migrator IN SCHEMA public GRANT USAGE ON TYPES TO nucleo_app',
    );
    // Las tablas y secuencias creadas antes de esta preparación también deben
    // quedar accesibles: las migraciones no conceden por sí solas a nucleo_app
    // (misma paridad que reiniciar-base-remota en producción).
    await cliente.query(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO nucleo_app',
    );
    await cliente.query('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO nucleo_app');
    // La bitácora conserva sus derechos especiales de la migración: solo insertar y leer.
    await cliente.query('REVOKE UPDATE, DELETE ON bitacora_auditoria FROM nucleo_app');
    await cliente.query('COMMIT');
  } catch (error) {
    await cliente.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    await cliente.end().catch(() => {});
  }
}

/** @returns {Promise<void>} */
export async function prepararBaseLocal() {
  const bloqueo = await open(rutaBloqueo, 'wx', 0o600).catch(() => {
    throw new ErrorConfiguracionLocal(
      'Ya existe un bloqueo de preparación. Comprueba que no siga otro proceso; si fue interrumpido, elimina únicamente .env.nucleo-setup.lock y vuelve a intentar.',
    );
  });
  /** @type {pg.Client | undefined} */
  let admin;
  try {
    const valores = await cargarEntornoLocal();
    const adminUrl = validarUrlLocal(valores.DATABASE_ADMIN_URL, 'postgres', 'postgres');
    admin = nuevoCliente(adminUrl);
    await admin.connect();
    await admin.query('SET standard_conforming_strings = on');
    /** @type {{ rows: { server_version_num: string }[] }} */
    const version = await admin.query('SHOW server_version_num');
    const numeroVersion = Number(version.rows[0]?.server_version_num);
    if (!Number.isInteger(numeroVersion) || numeroVersion < 180000 || numeroVersion >= 190000) {
      throw new ErrorConfiguracionLocal(
        'La preparación local requiere PostgreSQL 18. No se modificaron roles ni bases.',
      );
    }
    await admin.query('SELECT pg_advisory_lock(185317, 5)');
    const { existentes, bases } = await revisarObjetosExistentes(admin);
    /** @type {Map<RolAplicacion, URL>} */
    const conexiones = new Map();
    for (const rol of roles) {
      const variable = rol === 'nucleo_migrator' ? 'DATABASE_MIGRATION_URL' : 'DATABASE_URL';
      let valor = valores[variable];
      if (!valor) {
        if (existentes.has(rol))
          throw new ErrorConfiguracionLocal(
            'Ya existe un rol de Núcleo sin su conexión en .env. Recupera la contraseña existente; no se rotará automáticamente.',
          );
        const url = new URL(adminUrl);
        url.username = rol;
        url.password = randomBytes(32).toString('base64url');
        url.pathname = '/nucleo_dev';
        valor = url.toString();
        valores[variable] = valor;
      }
      conexiones.set(rol, validarUrlLocal(valor, rol, 'nucleo_dev'));
    }
    // La escritura precede a toda mutación de roles, bases y privilegios.
    await guardarEntorno(valores);
    for (const [rol, url] of conexiones) {
      if (!existentes.has(rol)) {
        await admin.query(
          `CREATE ROLE "${rol}" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD ${literalSql(decodeURIComponent(url.password))}`,
        );
      }
    }
    for (const base of BASES_PERMITIDAS) {
      if (!bases.has(base))
        await admin.query(
          `CREATE DATABASE "${base}" OWNER nucleo_migrator ENCODING 'UTF8' TEMPLATE template0`,
        );
      await configurarBase(adminUrl, base);
      for (const [rol, conexion] of conexiones) {
        const url = new URL(conexion);
        url.pathname = `/${base}`;
        const cliente = nuevoCliente(validarUrlLocal(url.toString(), rol, base));
        try {
          await cliente.connect();
          await cliente.query('SELECT 1');
        } finally {
          await cliente.end().catch(() => {});
        }
      }
      console.log(`${base}: preparada y conexión con ambos roles verificada.`);
    }
    console.log('Preparación terminada. Las credenciales permanecen en .env.');
  } finally {
    if (admin) await admin.end().catch(() => {});
    await bloqueo.close();
    await rm(rutaBloqueo, { force: true });
  }
}

const entrada = process.argv[1];
if (entrada && path.resolve(entrada) === fileURLToPath(import.meta.url)) {
  try {
    await prepararBaseLocal();
  } catch (error) {
    console.error(
      error instanceof ErrorConfiguracionLocal
        ? error.message
        : 'No se pudo preparar PostgreSQL. Revisa el servicio, los permisos y las conexiones de .env; las credenciales guardadas permiten retomar sin borrar datos.',
    );
    process.exitCode = 1;
  }
}
