import { createRequire } from 'node:module';
import pg from 'pg';
import { cargarEntornoLocal, validarUrlLocal } from './db-local.mjs';

const requireApi = createRequire(new URL('../apps/api/package.json', import.meta.url));
/** @type {typeof import('../apps/api/node_modules/stripe/cjs/stripe.cjs.node.js')} */
const Stripe = requireApi('stripe');

/** @typedef {InstanceType<typeof Stripe>} ClienteStripe */
/** @typedef {{plan_id:string, plan:string, nombre:string, periodicidad:'mensual'|'anual',
 * base:number, impuesto:number, monto:number}} Condicion */
/** @typedef {{id:string, version:number, precio_externo:string, importe_base_centavos:number,
 * impuesto_centavos:number, monto_centavos:number}} Oferta */

class ErrorCatalogo extends Error {}

/** @param {Condicion} condicion */
const intervalo = (condicion) =>
  /** @type {'month'|'year'} */ (condicion.periodicidad === 'anual' ? 'year' : 'month');

/** @param {Awaited<ReturnType<ClienteStripe['prices']['list']>>['data'][number]} precio @param {Condicion} condicion */
function coincide(precio, condicion) {
  return (
    precio.livemode === false &&
    precio.active &&
    precio.currency === 'mxn' &&
    precio.unit_amount === condicion.monto &&
    precio.billing_scheme === 'per_unit' &&
    precio.recurring?.interval === intervalo(condicion) &&
    precio.recurring.interval_count === 1 &&
    precio.recurring.usage_type === 'licensed'
  );
}

/** @param {ClienteStripe} stripe @param {Condicion} condicion @param {number} version
 * @param {string | undefined} piloto */
async function precioDeOferta(stripe, condicion, version, piloto) {
  if (
    piloto &&
    version === 1 &&
    condicion.plan === 'inicio' &&
    condicion.periodicidad === 'mensual'
  ) {
    const precio = await stripe.prices.retrieve(piloto);
    if (coincide(precio, condicion)) return precio;
  }
  const clave = `nucleo_prueba_${condicion.plan}_${condicion.periodicidad}_v${version}_${condicion.monto}`;
  const { data } = await stripe.prices.list({ lookup_keys: [clave], limit: 2 });
  if (data.length > 1) throw new ErrorCatalogo('Stripe devolvió más de un precio para una oferta.');
  return (
    data[0] ??
    stripe.prices.create(
      {
        lookup_key: clave,
        currency: 'mxn',
        unit_amount: condicion.monto,
        recurring: { interval: intervalo(condicion) },
        product_data: {
          name: `Núcleo ${condicion.nombre} ${condicion.periodicidad} (prueba)`,
          metadata: { nucleo_plan: condicion.plan },
        },
      },
      { idempotencyKey: clave },
    )
  );
}

/** @param {ClienteStripe} stripe @param {Condicion} condicion @param {string} precio */
async function verificarCheckout(stripe, condicion, precio) {
  const sesion = await stripe.checkout.sessions.create({
    mode: 'subscription',
    allowed_payment_method_types: ['card'],
    adaptive_pricing: { enabled: false },
    line_items: [{ price: precio, quantity: 1 }],
    success_url: 'http://localhost:8100/ajustes/plan',
    cancel_url: 'http://localhost:8100/ajustes/plan',
    metadata: { nucleo_verificacion_catalogo: 'true' },
  });
  if (sesion.livemode !== false || sesion.status !== 'open')
    throw new ErrorCatalogo('Stripe no abrió la sesión de Checkout de prueba.');
  const cerrada = await stripe.checkout.sessions.expire(sesion.id);
  if (cerrada.status !== 'expired' || cerrada.payment_status !== 'unpaid')
    throw new ErrorCatalogo('Revisa el cierre de la sesión de verificación en Stripe.');
  if (
    sesion.mode !== 'subscription' ||
    sesion.payment_status !== 'unpaid' ||
    sesion.currency !== 'mxn' ||
    sesion.amount_total !== condicion.monto
  ) {
    throw new ErrorCatalogo('Stripe no confirmó el importe esperado en Checkout.');
  }
}

/** @param {pg.Client} db @param {ClienteStripe} stripe @param {Condicion} condicion
 * @param {string|undefined} piloto @param {boolean} verificar */
async function publicar(db, stripe, condicion, piloto, verificar) {
  const scope = [condicion.plan_id, condicion.periodicidad];
  const actual = await db.query(
    `SELECT id, version, precio_externo, importe_base_centavos, impuesto_centavos, monto_centavos
     FROM oferta_suscripcion WHERE plan_id=$1 AND periodicidad=$2 AND moneda='MXN'
       AND proveedor='stripe' AND entorno='prueba' AND vigente_hasta IS NULL`,
    scope,
  );
  const vigente = /** @type {Oferta | undefined} */ (actual.rows[0]);
  const conservar =
    vigente &&
    vigente.importe_base_centavos === condicion.base &&
    vigente.impuesto_centavos === condicion.impuesto &&
    vigente.monto_centavos === condicion.monto;
  const version = conservar
    ? vigente.version
    : (
        await db.query(
          `SELECT coalesce(max(version),0)::int + 1 AS version FROM oferta_suscripcion
       WHERE plan_id=$1 AND periodicidad=$2 AND moneda='MXN' AND proveedor='stripe' AND entorno='prueba'`,
          scope,
        )
      ).rows[0].version;
  const precio = conservar
    ? await stripe.prices.retrieve(vigente.precio_externo)
    : await precioDeOferta(stripe, condicion, version, piloto);
  if (!coincide(precio, condicion))
    throw new ErrorCatalogo(
      `Revisa el precio de ${condicion.nombre} ${condicion.periodicidad} en el sandbox.`,
    );
  if (verificar) await verificarCheckout(stripe, condicion, precio.id);
  if (!conservar) {
    const fecha = (await db.query('SELECT clock_timestamp() AS ahora')).rows[0].ahora;
    if (vigente)
      await db.query('UPDATE oferta_suscripcion SET vigente_hasta=$2 WHERE id=$1', [
        vigente.id,
        fecha,
      ]);
    await db.query(
      `INSERT INTO oferta_suscripcion(plan_id, periodicidad, proveedor, entorno, moneda, version,
       importe_base_centavos, impuesto_centavos, monto_centavos, precio_externo, vigente_desde)
       VALUES ($1,$2,'stripe','prueba','MXN',$3,$4,$5,$6,$7,$8)`,
      [...scope, version, condicion.base, condicion.impuesto, condicion.monto, precio.id, fecha],
    );
  }
  return {
    plan: condicion.plan,
    periodicidad: condicion.periodicidad,
    version,
    monto_centavos: condicion.monto,
    cambio: conservar ? 'conservada' : 'publicada',
    checkout_verificado: verificar,
  };
}

async function ejecutar() {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== '--verificar'))
    throw new ErrorCatalogo(
      'Usa pnpm stripe:publicar-ofertas con la opción --verificar si necesitas probar Checkout.',
    );
  const entorno = await cargarEntornoLocal();
  const clave = entorno.STRIPE_API_KEY;
  if (!clave || !/^sk_test_[A-Za-z0-9]{8,200}$/.test(clave))
    throw new ErrorCatalogo('Configura la clave de Stripe de prueba en el .env local.');
  const stripe = new Stripe(clave, { timeout: 5000, maxNetworkRetries: 0 });
  const url = validarUrlLocal(entorno.DATABASE_MIGRATION_URL, 'nucleo_migrator', 'nucleo_dev');
  const db = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 5000 });
  await db.connect();
  try {
    await db.query('BEGIN');
    await db.query("SET LOCAL timezone = 'UTC'");
    await db.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('nucleo:publicar-ofertas-prueba',0))",
    );
    const { rows } = await db.query(`
      SELECT p.id AS plan_id, p.clave AS plan, p.nombre, v.periodicidad,
        (v.importe*100)::int AS base, round(v.importe*i.tasa*100)::int AS impuesto,
        ((v.importe*100) + round(v.importe*i.tasa*100))::int AS monto
      FROM public.plan p
      CROSS JOIN LATERAL (VALUES ('mensual',p.precio_mensual_mxn),('anual',p.precio_anual_mxn)) v(periodicidad,importe)
      JOIN public.impuesto i ON i.empresa_id IS NULL AND i.clave='iva_16' AND i.tasa IS NOT NULL
      WHERE p.visible AND v.importe > 0 ORDER BY p.orden, v.periodicidad DESC
    `);
    const condiciones = /** @type {Condicion[]} */ (rows);
    if (!condiciones.length)
      throw new ErrorCatalogo('Siembra el catálogo de planes e impuestos antes de publicar.');
    const resultado = [];
    for (const condicion of condiciones)
      resultado.push(
        await publicar(db, stripe, condicion, entorno.STRIPE_INICIO_PRECIO_ID, args.length === 1),
      );
    await db.query('COMMIT');
    process.stdout.write(JSON.stringify(resultado, null, 2) + '\n');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    await db.end();
  }
}

await ejecutar().catch((error) => {
  const mensaje =
    error instanceof ErrorCatalogo
      ? error.message
      : 'No se pudo actualizar el catálogo de Stripe de prueba. Revisa la conexión y el sandbox.';
  process.stderr.write(mensaje + '\n');
  process.exitCode = 1;
});
