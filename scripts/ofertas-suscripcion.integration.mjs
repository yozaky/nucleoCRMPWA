import assert from 'node:assert/strict';
import { test } from 'node:test';
import pg from 'pg';
import { cargarEntornoLocal, validarUrlLocal } from './db-local.mjs';

const entorno = await cargarEntornoLocal();
const migrador = validarUrlLocal(entorno.DATABASE_MIGRATION_URL, 'nucleo_migrator', 'nucleo_dev');
const aplicacion = validarUrlLocal(entorno.DATABASE_URL, 'nucleo_app', 'nucleo_dev');
migrador.pathname = '/nucleo_test';
aplicacion.pathname = '/nucleo_test';

/** @param {pg.Client} db @param {string} codigo @param {() => Promise<unknown>} trabajo */
async function rechaza(db, codigo, trabajo) {
  await db.query('SAVEPOINT prueba_error');
  try {
    await assert.rejects(trabajo, { code: codigo });
  } finally {
    await db.query('ROLLBACK TO SAVEPOINT prueba_error');
    await db.query('RELEASE SAVEPOINT prueba_error');
  }
}

test('el catálogo conserva versiones cerradas y protege importes y vigencias', async () => {
  const db = new pg.Client({ connectionString: migrador.href, connectionTimeoutMillis: 5000 });
  await db.connect();
  try {
    await db.query('BEGIN');
    await db.query("SET LOCAL timezone = 'UTC'");
    /** @param {number} version @param {number} importe @param {string} desde
     * @param {{periodicidad?: string, entorno?: string, total?: number}} [opciones] */
    const publicar = (version, importe, desde, opciones = {}) =>
      db.query(
        `INSERT INTO oferta_suscripcion (plan_id, version, proveedor, entorno, periodicidad, moneda,
         importe_base_centavos, impuesto_centavos, monto_centavos, precio_externo, vigente_desde)
         SELECT id, $1, 'stripe', $2, $3, 'MXN', $4, 3184, $5, $6, $7 FROM plan WHERE clave='inicio'
         RETURNING id, monto_centavos`,
        [
          version,
          opciones.entorno ?? 'prueba',
          opciones.periodicidad ?? 'mensual',
          importe,
          opciones.total ?? importe + 3184,
          `price_NucleoOfertaSintetica${version}`,
          desde,
        ],
      );
    const [primera] = (await publicar(1, 19900, '2026-01-01T00:00:00Z')).rows;
    assert.equal(primera.monto_centavos, 23084);
    await rechaza(db, '23514', () =>
      db.query('UPDATE oferta_suscripcion SET precio_externo=$2 WHERE id=$1', [
        primera.id,
        'price_OtraOfertaSintetica',
      ]),
    );
    await rechaza(db, '23P01', () => publicar(2, 20900, '2026-01-15T00:00:00Z'));
    await db.query('UPDATE oferta_suscripcion SET vigente_hasta=$2 WHERE id=$1', [
      primera.id,
      '2026-02-01T00:00:00Z',
    ]);
    await rechaza(db, '23514', () =>
      db.query('UPDATE oferta_suscripcion SET vigente_hasta=null WHERE id=$1', [primera.id]),
    );
    const [nueva] = (await publicar(2, 20900, '2026-02-01T00:00:00Z')).rows;
    assert.notEqual(nueva.id, primera.id);
    const [anual] = (await publicar(3, 199000, '2026-02-01T00:00:00Z', { periodicidad: 'anual' }))
      .rows;
    const [produccion] = (
      await publicar(4, 21900, '2026-02-01T00:00:00Z', { entorno: 'produccion' })
    ).rows;
    assert.ok(anual.id && produccion.id);
    await rechaza(db, '23514', () =>
      publicar(5, 20900, '2026-03-01T00:00:00Z', {
        entorno: 'produccion',
        periodicidad: 'anual',
        total: 1,
      }),
    );
    const { rows } = await db.query(
      `SELECT id, monto_centavos FROM oferta_suscripcion
       WHERE id=ANY($1::uuid[]) ORDER BY version`,
      [[primera.id, nueva.id]],
    );
    assert.deepEqual(rows, [primera, nueva]);
  } finally {
    await db.query('ROLLBACK');
    await db.end();
  }
});

test('la API puede leer el catálogo y los registros anteriores conservan un vínculo opcional', async () => {
  const db = new pg.Client({ connectionString: aplicacion.href, connectionTimeoutMillis: 5000 });
  await db.connect();
  try {
    const { rows } = await db.query(`
      SELECT has_table_privilege(current_user, 'oferta_suscripcion', 'SELECT') AS lectura,
             has_table_privilege(current_user, 'oferta_suscripcion', 'INSERT,UPDATE,DELETE') AS escritura
    `);
    assert.deepEqual(rows, [{ lectura: true, escritura: false }]);
    const columnas = await db.query(`
      SELECT table_name, is_nullable FROM information_schema.columns WHERE table_schema='public'
        AND table_name IN ('intento_pago_stripe','suscripcion','cobro_suscripcion') AND column_name='oferta_id'
      ORDER BY table_name
    `);
    assert.deepEqual(columnas.rows, [
      { table_name: 'cobro_suscripcion', is_nullable: 'YES' },
      { table_name: 'intento_pago_stripe', is_nullable: 'YES' },
      { table_name: 'suscripcion', is_nullable: 'YES' },
    ]);
  } finally {
    await db.end();
  }
});
