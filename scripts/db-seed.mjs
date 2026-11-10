import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import datos from '../apps/api/prisma/semilla.json' with { type: 'json' };
import registro from '../apps/api/src/auth/registro-defaults.json' with { type: 'json' };
import { CAPACIDADES, PERMISOS, PLANES, ROLES } from '../packages/shared/dist/index.js';
import { cargarEntornoLocal, ErrorConfiguracionLocal, validarUrlLocal } from './db-local.mjs';
import { opcionesPrisma } from './db-prisma.mjs';

/** @param {pg.Client} cliente */
export async function sembrarCatalogos(cliente) {
  if (
    [...PERMISOS].sort().join() !==
      datos.permisos
        .map((p) => p.clave)
        .sort()
        .join() ||
    [...CAPACIDADES].sort().join() !==
      datos.capacidades
        .map((c) => c.clave)
        .sort()
        .join() ||
    [...PLANES].sort().join() !==
      datos.planes
        .map((p) => p.clave)
        .sort()
        .join() ||
    [...ROLES].sort().join() !==
      datos.roles
        .map((r) => r.clave)
        .sort()
        .join()
  ) {
    throw new ErrorConfiguracionLocal('La semilla no coincide con los contratos compartidos.');
  }
  await cliente.query('SELECT pg_advisory_xact_lock(185317, 13)');
  for (const [tipo, contenido] of [
    ['integral', registro.documentos.aviso_integral],
    ['simplificado', registro.documentos.aviso_simplificado],
  ]) {
    await cliente.query(
      `INSERT INTO aviso_privacidad_version (tipo,version,contenido,vigente_desde)
       VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
      [tipo, registro.documentos.version, contenido, registro.documentos.vigente_desde],
    );
  }
  for (const permiso of datos.permisos) {
    await cliente.query(
      'INSERT INTO permiso (clave,modulo,descripcion) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
      [permiso.clave, permiso.modulo, permiso.descripcion],
    );
  }
  for (const rol of datos.roles) {
    await cliente.query(
      'INSERT INTO rol (clave,nombre,es_sistema) VALUES ($1,$2,true) ON CONFLICT DO NOTHING',
      [rol.clave, rol.nombre],
    );
    const { rows } = await cliente.query(
      'SELECT id FROM rol WHERE empresa_id IS NULL AND clave=$1',
      [rol.clave],
    );
    for (const [permiso, alcance] of Object.entries(rol.permisos)) {
      if (!PERMISOS.some((p) => p === permiso) || !['todos', 'propios'].includes(alcance)) {
        throw new ErrorConfiguracionLocal('La semilla contiene un permiso o alcance desconocido.');
      }
      await cliente.query(
        'INSERT INTO rol_permiso (rol_id,permiso_clave,alcance) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
        [rows[0].id, permiso, alcance],
      );
    }
  }
  for (const capacidad of datos.capacidades) {
    await cliente.query(
      'INSERT INTO capacidad (clave,tipo,nombre) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
      [capacidad.clave, capacidad.tipo, capacidad.nombre],
    );
  }
  for (const plan of datos.planes) {
    await cliente.query(
      `INSERT INTO plan (clave,nombre,precio_mensual_mxn,precio_anual_mxn,orden)
      VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
      [plan.clave, plan.nombre, plan.mensual, plan.anual, plan.orden],
    );
    const { rows } = await cliente.query('SELECT id FROM plan WHERE clave=$1', [plan.clave]);
    for (const [clave, valor] of Object.entries(plan.limites)) {
      await cliente.query(
        `INSERT INTO plan_limite (plan_id,limite_clave,valor) VALUES ($1,$2,$3)
         ON CONFLICT (plan_id,limite_clave) DO UPDATE SET valor = EXCLUDED.valor`,
        [rows[0].id, clave, valor],
      );
    }
    for (const clave of plan.capacidades) {
      await cliente.query(
        'INSERT INTO plan_capacidad (plan_id,capacidad_clave) VALUES ($1,$2) ON CONFLICT DO NOTHING',
        [rows[0].id, clave],
      );
    }
  }
  for (const unidad of datos.unidades) {
    await cliente.query(
      'INSERT INTO unidad_medida (clave_sat,nombre,abreviatura) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
      [unidad.clave_sat, unidad.nombre, unidad.abreviatura],
    );
  }
  for (const impuesto of datos.impuestos) {
    await cliente.query(
      "INSERT INTO impuesto (clave,nombre,tipo,tasa) VALUES ($1,$2,'IVA',$3) ON CONFLICT DO NOTHING",
      [impuesto.clave, impuesto.nombre, impuesto.tasa],
    );
  }
  for (const metodo of datos.metodos_pago) {
    await cliente.query(
      'INSERT INTO metodo_pago (clave,nombre) VALUES ($1,$2) ON CONFLICT DO NOTHING',
      [metodo.clave, metodo.nombre],
    );
  }
}

/** @param {string[]} argumentos */
export async function ejecutarSemilla(argumentos) {
  const { base } = opcionesPrisma(['migrate', ...argumentos]);
  const valores = await cargarEntornoLocal();
  const url = validarUrlLocal(valores.DATABASE_MIGRATION_URL, 'nucleo_migrator', 'nucleo_dev');
  url.pathname = `/${base}`;
  const cliente = new pg.Client({
    connectionString: url.href,
    connectionTimeoutMillis: 5000,
    statement_timeout: 30_000,
  });
  try {
    await cliente.connect();
    await cliente.query('BEGIN');
    await sembrarCatalogos(cliente);
    await cliente.query('COMMIT');
    console.log(`${base}: cuatro planes, roles, permisos y catálogos sembrados.`);
  } catch (error) {
    await cliente.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    await cliente.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await ejecutarSemilla(process.argv.slice(2));
  } catch (error) {
    console.error(
      error instanceof ErrorConfiguracionLocal
        ? error.message
        : 'No se pudo sembrar. Verifica las migraciones y la conexión local del migrador.',
    );
    process.exitCode = 1;
  }
}
