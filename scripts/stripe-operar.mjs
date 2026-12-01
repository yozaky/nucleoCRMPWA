import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { cargarEntornoLocal, validarUrlLocal } from './db-local.mjs';

const eventoValido = /^evt_[A-Za-z0-9_]{1,128}$/;
const empresaValida = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const tipos = new Set([
  'invoice.payment_succeeded',
  'invoice.payment_failed',
  'checkout.session.expired',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'customer.updated',
  'charge.refunded',
  'refund.created',
  'refund.updated',
  'charge.dispute.closed',
]);

class ErrorOperacionStripe extends Error {}

/**
 * @param {string[]} args
 * @returns {{accion: 'estado', base: 'nucleo_dev' | 'nucleo_test'} |
 * {accion: 'intento' | 'reintentar' | 'recuperar', base: 'nucleo_dev' | 'nucleo_test', id: string}}
 */
export function opcionesStripe(args) {
  const prueba = args.at(-1) === '--test';
  const base = prueba ? 'nucleo_test' : 'nucleo_dev';
  const posiciones = prueba ? args.slice(0, -1) : args;
  const [accion, id] = posiciones;
  if (accion === 'estado' && posiciones.length === 1) return { accion, base };
  if (id && posiciones.length === 2) {
    if (accion === 'intento' && empresaValida.test(id)) return { accion, base, id };
    if ((accion === 'reintentar' || accion === 'recuperar') && eventoValido.test(id))
      return { accion, base, id };
  }
  throw new ErrorOperacionStripe(
    'Usa stripe:operar estado, intento <empresa>, reintentar <evento> o recuperar <evento>. Agrega --test para nucleo_test.',
  );
}

/** @param {unknown} valor @returns {Record<string, unknown>} */
function campos(valor) {
  return typeof valor === 'object' && valor !== null
    ? /** @type {Record<string, unknown>} */ (valor)
    : {};
}

/** @param {string} id @param {unknown} recibido */
export function proyectarEvento(id, recibido) {
  const evento = campos(recibido);
  const datos = campos(evento['data']);
  const objeto = campos(datos['object']);
  const antes = campos(campos(datos['previous_attributes'])['invoice_settings']);
  const tipo = evento['type'];
  const referencia = objeto['id'];
  if (
    evento['id'] !== id ||
    evento['livemode'] !== false ||
    evento['account'] ||
    typeof tipo !== 'string' ||
    !tipos.has(tipo) ||
    (tipo === 'customer.updated' && !Object.hasOwn(antes, 'default_payment_method')) ||
    typeof referencia !== 'string'
  )
    throw new ErrorOperacionStripe('El evento no corresponde al flujo de prueba de Núcleo.');
  return { id, tipo, referencia };
}

/** @param {string} id @param {string | undefined} clave */
async function recuperarStripe(id, clave) {
  if (!clave || !/^sk_test_[a-zA-Z0-9]{8,200}$/.test(clave))
    throw new ErrorOperacionStripe('Configura la clave de Stripe de prueba en el .env local.');
  /** @type {typeof import('../apps/api/node_modules/stripe/cjs/stripe.cjs.node.js')} */
  const Stripe = createRequire(new URL('../apps/api/package.json', import.meta.url))('stripe');
  const stripe = new Stripe(clave, { timeout: 5000, maxNetworkRetries: 0 });
  return proyectarEvento(id, await stripe.events.retrieve(id));
}

/** @param {pg.Client} db */
async function estado(db) {
  const { rows } = await db.query(`
    SELECT count(*) FILTER (WHERE intentos < 12)::int AS pendientes,
      count(*) FILTER (WHERE reclamado_hasta > CURRENT_TIMESTAMP)::int AS reclamados,
      count(*) FILTER (WHERE intentos >= 12 AND
        (reclamado_hasta IS NULL OR reclamado_hasta <= CURRENT_TIMESTAMP))::int AS agotados,
      min(recibido_en) AS pendiente_mas_antiguo
    FROM nucleo_jobs.evento_facturacion_stripe WHERE procesado_en IS NULL
  `);
  return rows[0];
}

/** @param {pg.Client} db @param {string} empresa */
async function intento(db, empresa) {
  await db.query('BEGIN');
  try {
    await db.query("SET LOCAL timezone = 'UTC'");
    await db.query("SELECT set_config('app.empresa_id', $1, true)", [empresa]);
    const { rows } = await db.query(
      `SELECT id AS intento_id, estado, creado_en, checkout_externo IS NOT NULL AS checkout_registrado,
        estado = 'pendiente' AND creado_en <= CURRENT_TIMESTAMP - interval '2 hours' AS requiere_revision
      FROM public.intento_pago_stripe WHERE empresa_id = $1 AND estado <> 'cerrado'`,
      [empresa],
    );
    await db.query('COMMIT');
    return rows[0] ?? null;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }
}

/** @param {string[]} args */
async function operar(args) {
  const opciones = opcionesStripe(args);
  const entorno = await cargarEntornoLocal();
  const url = validarUrlLocal(entorno.DATABASE_MIGRATION_URL, 'nucleo_migrator', 'nucleo_dev');
  url.pathname = '/' + opciones.base;
  const db = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 5000 });
  try {
    await db.connect();
    switch (opciones.accion) {
      case 'estado':
        return await estado(db);
      case 'intento':
        return await intento(db, opciones.id);
      case 'reintentar': {
        const resultado = await db.query(
          `UPDATE nucleo_jobs.evento_facturacion_stripe
          SET intentos = 0, reintentar_en = CURRENT_TIMESTAMP, reclamado_hasta = NULL, llave_reclamo = NULL
          WHERE id = $1 AND procesado_en IS NULL AND intentos > 0
            AND (reclamado_hasta IS NULL OR reclamado_hasta <= CURRENT_TIMESTAMP)`,
          [opciones.id],
        );
        return { programado: resultado.rowCount === 1 };
      }
      case 'recuperar': {
        const evento = await recuperarStripe(opciones.id, entorno.STRIPE_API_KEY);
        const { rows } = await db.query(
          'SELECT nucleo_jobs.registrar_evento_stripe($1, $2, $3) AS pendiente',
          [evento.id, evento.tipo, evento.referencia],
        );
        const pendiente = rows[0]?.pendiente;
        if (typeof pendiente !== 'boolean')
          throw new ErrorOperacionStripe('La referencia de Stripe requiere revisión.');
        return { registrado: true, pendiente };
      }
    }
  } finally {
    await db.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log(JSON.stringify(await operar(process.argv.slice(2))));
  } catch (error) {
    console.error(
      error instanceof ErrorOperacionStripe
        ? error.message
        : 'No se pudo completar la operación. Revisa PostgreSQL local y el sandbox de Stripe.',
    );
    process.exitCode = 1;
  }
}
