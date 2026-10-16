import assert from 'node:assert/strict';
import { test } from 'node:test';
import pg from 'pg';
import { cargarEntornoLocal, validarUrlLocal } from './db-local.mjs';

const tablas = [
  'usuario',
  'empresa',
  'rol',
  'permiso',
  'rol_permiso',
  'membresia',
  'invitacion',
  'sesion',
  'dispositivo',
  'push_suscripcion',
  'mfa_metodo',
  'plan',
  'capacidad',
  'plan_capacidad',
  'plan_limite',
  'suscripcion',
  'suscripcion_ajuste',
  'cobro_suscripcion',
  'uso_empresa',
  'archivo',
  'unidad_medida',
  'impuesto',
  'metodo_pago',
];
const negocios = [
  'membresia',
  'invitacion',
  'suscripcion',
  'suscripcion_ajuste',
  'cobro_suscripcion',
  'uso_empresa',
  'archivo',
];

/**
 * Cada prueba revierte todo lo que escribe; nunca conecta a otra base.
 * @param {(cliente: pg.Client) => Promise<void>} accion
 * @param {'nucleo_app' | 'nucleo_migrator'} rol
 */
async function transaccion(accion, rol = 'nucleo_app') {
  const valores = await cargarEntornoLocal();
  const variable = rol === 'nucleo_app' ? 'DATABASE_URL' : 'DATABASE_MIGRATION_URL';
  const url = validarUrlLocal(valores[variable], rol, 'nucleo_dev');
  url.pathname = '/nucleo_test';
  const cliente = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 5000 });
  try {
    await cliente.connect();
    await cliente.query('BEGIN');
    await accion(cliente);
  } finally {
    await cliente.query('ROLLBACK').catch(() => {});
    await cliente.end();
  }
}

/** @param {pg.Client} cliente @param {string} empresa */
async function fijarEmpresa(cliente, empresa) {
  await cliente.query("SELECT set_config('app.empresa_id', $1, true)", [empresa]);
}

/** @param {pg.Client} cliente @param {string} sql @param {unknown[]} valores @param {string} codigo */
async function rechazar(cliente, sql, valores, codigo) {
  await cliente.query('SAVEPOINT rechazo');
  try {
    await assert.rejects(cliente.query(sql, valores), { code: codigo });
  } finally {
    await cliente.query('ROLLBACK TO SAVEPOINT rechazo');
    await cliente.query('RELEASE SAVEPOINT rechazo');
  }
}

/** @param {pg.Client} cliente @param {string} empresa */
async function crearArchivo(cliente, empresa) {
  const { rows } = await cliente.query(
    `INSERT INTO archivo
    (empresa_id, categoria, nombre_original, mime, tamano_bytes, sha256, ruta_storage)
    VALUES ($1, 'pdf', 'prueba.pdf', 'application/pdf', 12, $2, 'pruebas/sintetico')
    RETURNING id::text`,
    [empresa, '0'.repeat(64)],
  );
  return /** @type {string} */ (rows[0].id);
}

/** @param {pg.Client} cliente */
async function crearDosEmpresas(cliente) {
  /** @type {{ rows: { a: string, b: string, usuario: string }[] }} */
  const ids = await cliente.query(
    'SELECT uuidv7()::text AS a, uuidv7()::text AS b, uuidv7()::text AS usuario',
  );
  const id = ids.rows[0];
  assert.ok(id);
  await cliente.query(
    `INSERT INTO usuario (id, correo, password_hash, nombre)
    VALUES ($1, $2, 'hash-sintetico-sin-password-real', 'Persona de prueba')`,
    [id.usuario, `${id.usuario}@ejemplo.invalid`],
  );
  /** @type {{ empresa: string, membresia: string, rol: string, archivo: string }[]} */
  const empresas = [];
  for (const empresa of [id.a, id.b]) {
    await fijarEmpresa(cliente, empresa);
    await cliente.query(
      `INSERT INTO empresa (id, slug, nombre_comercial)
      VALUES ($1, $2, 'Negocio de prueba')`,
      [empresa, `prueba-${empresa}`],
    );
    const rol = await cliente.query(
      `INSERT INTO rol (empresa_id, clave, nombre, es_sistema)
      VALUES ($1, 'dueno', 'Rol de prueba', false) RETURNING id::text`,
      [empresa],
    );
    const membresia = await cliente.query(
      `INSERT INTO membresia (empresa_id, usuario_id, rol_id)
      VALUES ($1, $2, $3) RETURNING id::text`,
      [empresa, id.usuario, rol.rows[0].id],
    );
    empresas.push({
      empresa,
      membresia: membresia.rows[0].id,
      rol: rol.rows[0].id,
      archivo: await crearArchivo(cliente, empresa),
    });
  }
  const [a, b] = empresas;
  assert.ok(a && b);
  await fijarEmpresa(cliente, a.empresa);
  return { a, b, usuario: id.usuario };
}

test('la migración contiene únicamente las 23 tablas iniciales y sus extensiones', async () => {
  await transaccion(async (cliente) => {
    const { rows } = await cliente.query(`SELECT tablename FROM pg_tables
      WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`);
    assert.deepEqual(rows.map((fila) => fila.tablename).sort(), [...tablas].sort());
    const extension = await cliente.query(`SELECT count(*)::int AS total FROM pg_extension
      WHERE extname IN ('citext', 'pg_trgm', 'unaccent')`);
    assert.equal(extension.rows[0].total, 3);
    const funcion = await cliente.query("SELECT f_unaccent('Núcleo MÉXICO') AS texto");
    assert.equal(funcion.rows[0].texto, 'Nucleo MEXICO');
  });
});

test('el rol de aplicación no es dueño ni puede omitir RLS o editar catálogos', async () => {
  await transaccion(async (cliente) => {
    const { rows } = await cliente.query(`SELECT rolsuper, rolbypassrls, rolcreatedb, rolcreaterole
      FROM pg_roles WHERE rolname = current_user`);
    assert.deepEqual(rows[0], {
      rolsuper: false,
      rolbypassrls: false,
      rolcreatedb: false,
      rolcreaterole: false,
    });
    const propiedad = await cliente.query(`SELECT count(*)::int AS total FROM pg_class
      WHERE relowner = (SELECT oid FROM pg_roles WHERE rolname = current_user)`);
    assert.equal(propiedad.rows[0].total, 0);
    await rechazar(
      cliente,
      "INSERT INTO plan (clave,nombre,precio_mensual_mxn,precio_anual_mxn,orden) VALUES ('gratis','Prueba',0,0,0)",
      [],
      '42501',
    );
    await rechazar(cliente, 'SELECT * FROM _prisma_migrations', [], '42501');
    await rechazar(cliente, 'SELECT habilitar_rls($1::regclass)', ['archivo'], '42501');
  });
});

test('todas las tablas de empresa tienen RLS forzada, índices y trigger de versión', async () => {
  await transaccion(async (cliente) => {
    const resultado = await cliente.query(
      `SELECT relname, relrowsecurity, relforcerowsecurity
      FROM pg_class WHERE relname = ANY($1::text[]) AND relnamespace = 'public'::regnamespace`,
      [[...negocios, 'empresa', 'rol', 'impuesto', 'rol_permiso']],
    );
    assert.equal(resultado.rowCount, 11);
    for (const fila of resultado.rows) {
      assert.equal(fila.relrowsecurity, true);
      assert.equal(fila.relforcerowsecurity, true);
    }
    const triggers = await cliente.query(`SELECT c.relname FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid WHERE NOT t.tgisinternal AND t.tgname = 'version_actualizada'`);
    assert.deepEqual(triggers.rows.map((f) => f.relname).sort(), [...negocios].sort());
    const indices = await cliente.query(`SELECT tablename FROM pg_indexes
      WHERE indexname LIKE '%_activos_idx' AND schemaname = 'public'`);
    assert.deepEqual(indices.rows.map((f) => f.tablename).sort(), [...negocios].sort());
  });
});

test('RLS aísla SELECT, INSERT, UPDATE y DELETE entre dos empresas', async () => {
  await transaccion(async (cliente) => {
    const { a, b } = await crearDosEmpresas(cliente);
    const visibles = await cliente.query('SELECT id::text FROM archivo');
    assert.deepEqual(visibles.rows, [{ id: a.archivo }]);
    assert.equal((await cliente.query('SELECT id FROM empresa')).rowCount, 1);
    assert.equal((await cliente.query('SELECT id FROM membresia')).rowCount, 1);
    assert.equal(
      (await cliente.query('UPDATE archivo SET tamano_bytes = 99 WHERE id = $1', [b.archivo]))
        .rowCount,
      0,
    );
    assert.equal(
      (await cliente.query('DELETE FROM archivo WHERE id = $1', [b.archivo])).rowCount,
      0,
    );
    await rechazar(
      cliente,
      `INSERT INTO archivo (empresa_id,categoria,nombre_original,mime,tamano_bytes,sha256,ruta_storage)
      VALUES ($1,'pdf','prueba.pdf','application/pdf',1,$2,'pruebas/rechazado')`,
      [b.empresa, '0'.repeat(64)],
      '42501',
    );
    await rechazar(
      cliente,
      'UPDATE archivo SET empresa_id = $1 WHERE id = $2',
      [b.empresa, a.archivo],
      '42501',
    );
    await fijarEmpresa(cliente, b.empresa);
    assert.deepEqual((await cliente.query('SELECT id::text FROM archivo')).rows, [
      { id: b.archivo },
    ]);
  });
});

test('sin empresa fijada no se ven filas ni se pueden insertar archivos', async () => {
  await transaccion(async (cliente) => {
    const { a } = await crearDosEmpresas(cliente);
    await fijarEmpresa(cliente, '');
    for (const tabla of ['empresa', 'membresia', 'archivo']) {
      assert.equal((await cliente.query(`SELECT id FROM ${tabla}`)).rowCount, 0);
    }
    await rechazar(
      cliente,
      `INSERT INTO archivo (empresa_id,categoria,nombre_original,mime,tamano_bytes,sha256,ruta_storage)
      VALUES ($1,'pdf','prueba.pdf','application/pdf',1,$2,'pruebas/rechazado')`,
      [a.empresa, '0'.repeat(64)],
      '42501',
    );
  });
});

test('las llaves compuestas impiden autoría y logos de otra empresa', async () => {
  await transaccion(async (cliente) => {
    const { a, b } = await crearDosEmpresas(cliente);
    await rechazar(
      cliente,
      'UPDATE archivo SET creado_por = $1 WHERE id = $2',
      [b.membresia, a.archivo],
      '23503',
    );
    await rechazar(
      cliente,
      'UPDATE empresa SET logo_archivo_id = $1 WHERE id = $2',
      [b.archivo, a.empresa],
      '23503',
    );
    await cliente.query('UPDATE archivo SET creado_por = $1 WHERE id = $2', [
      a.membresia,
      a.archivo,
    ]);
    await cliente.query('UPDATE empresa SET logo_archivo_id = $1 WHERE id = $2', [
      a.archivo,
      a.empresa,
    ]);
  });
});

test('el rol privado de otra empresa no se ve ni se puede asignar', async () => {
  await transaccion(async (cliente) => {
    const { a, b } = await crearDosEmpresas(cliente);
    assert.equal((await cliente.query('SELECT id FROM rol WHERE id = $1', [b.rol])).rowCount, 0);
    await rechazar(
      cliente,
      'UPDATE membresia SET rol_id = $1 WHERE id = $2',
      [b.rol, a.membresia],
      '23503',
    );
    await rechazar(
      cliente,
      "INSERT INTO rol (clave,nombre,es_sistema) VALUES ('vendedor','Prueba',true)",
      [],
      '42501',
    );
  });
});

test('el trigger controla versión y fecha aunque el cliente envíe otros valores', async () => {
  await transaccion(async (cliente) => {
    const { a } = await crearDosEmpresas(cliente);
    const { rows } = await cliente.query(
      `UPDATE archivo SET tamano_bytes=15,
      version=999, actualizado_en='2000-01-01' WHERE id=$1
      RETURNING version, actualizado_en > creado_en AS posterior`,
      [a.archivo],
    );
    assert.deepEqual(rows[0], { version: 2, posterior: true });
    assert.match(
      a.archivo,
      /^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
    );
    await rechazar(
      cliente,
      "UPDATE archivo SET categoria='desconocida' WHERE id=$1",
      [a.archivo],
      '23514',
    );
    await rechazar(
      cliente,
      "INSERT INTO uso_empresa (empresa_id,limite_clave,periodo,valor) VALUES ($1,'clientes','total',-1)",
      [a.empresa],
      '23514',
    );
  });
});

test('los catálogos del sistema no admiten claves duplicadas con empresa nula', async () => {
  await transaccion(async (cliente) => {
    await cliente.query(
      "INSERT INTO rol (clave,nombre,es_sistema) VALUES ('dueno','Prueba',true) ON CONFLICT DO NOTHING",
    );
    await rechazar(
      cliente,
      "INSERT INTO rol (clave,nombre,es_sistema) VALUES ('dueno','Duplicado',true)",
      [],
      '23505',
    );
    await cliente.query(
      "INSERT INTO impuesto (clave,nombre,tipo,tasa) VALUES ('iva_16','IVA de prueba','IVA',0.16) ON CONFLICT DO NOTHING",
    );
    await rechazar(
      cliente,
      "INSERT INTO impuesto (clave,nombre,tipo,tasa) VALUES ('iva_16','Duplicado','IVA',0.16)",
      [],
      '23505',
    );
    await rechazar(
      cliente,
      "INSERT INTO impuesto (clave,nombre,tipo,tasa) VALUES ('iva_8','Sin tasa','IVA',null)",
      [],
      '23514',
    );
  }, 'nucleo_migrator');
});

test('habilitar_rls es repetible y rechaza tablas que carecen de empresa_id', async () => {
  await transaccion(async (cliente) => {
    await cliente.query("SELECT habilitar_rls('archivo'::regclass)");
    await cliente.query("SELECT habilitar_rls('archivo'::regclass)");
    const { rows } = await cliente.query(
      "SELECT count(*)::int AS total FROM pg_policies WHERE tablename='archivo' AND policyname='aislamiento'",
    );
    assert.equal(rows[0].total, 1);
    await rechazar(cliente, "SELECT habilitar_rls('usuario'::regclass)", [], 'P0001');
  }, 'nucleo_migrator');
});
