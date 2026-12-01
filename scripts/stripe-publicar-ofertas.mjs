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
/** @typedef {'prueba'|'produccion'} Modo */

class ErrorCatalogo extends Error {}

/** @param {Condicion} condicion */
const intervalo = (condicion) =>
  /** @type {'month'|'year'} */ (condicion.periodicidad === 'anual' ? 'year' : 'month');

/** @param {Awaited<ReturnType<ClienteStripe['prices']['list']>>['data'][number]} precio
 * @param {Condicion} condicion @param {Modo} modo */
function coincide(precio, condicion, modo) {
  return (
    precio.livemode === (modo === 'produccion') &&
    precio.active &&
    precio.currency === 'mxn' &&
    precio.unit_amount === condicion.monto &&
    precio.billing_scheme === 'per_unit' &&
    precio.recurring?.interval === intervalo(condicion) &&
    precio.recurring.interval_count === 1 &&
    precio.recurring.usage_type === 'licensed'
  );
}

/** @param {ClienteStripe} stripe @param {Condicion} condicion @param {Modo} modo */
async function productoDeOferta(stripe, condicion, modo) {
  const id = `nucleo_${modo}_${condicion.plan}`;
  const nombre = `Núcleo ${condicion.nombre}${modo === 'prueba' ? ' (prueba)' : ''}`;
  const metadata = { nucleo_plan: condicion.plan, nucleo_modo: modo };
  let producto;
  try {
    producto = await stripe.products.retrieve(id);
  } catch (error) {
    if (
      !(error instanceof Stripe.errors.StripeInvalidRequestError) ||
      error.code !== 'resource_missing'
    )
      throw error;
    producto = await stripe.products.create({ id, name: nombre, metadata }, { idempotencyKey: id });
  }
  if (
    !producto.active ||
    producto.livemode !== (modo === 'produccion') ||
    producto.metadata.nucleo_plan !== condicion.plan ||
    producto.metadata.nucleo_modo !== modo
  )
    throw new ErrorCatalogo(`Revisa el producto de ${condicion.nombre} en Stripe.`);
  return producto.id;
}

/** @param {ClienteStripe} stripe @param {Condicion} condicion @param {number} version
 * @param {Modo} modo @param {string | undefined} piloto */
async function precioDeOferta(stripe, condicion, version, modo, piloto) {
  if (
    piloto &&
    version === 1 &&
    condicion.plan === 'inicio' &&
    condicion.periodicidad === 'mensual'
  ) {
    const precio = await stripe.prices.retrieve(piloto);
    if (coincide(precio, condicion, modo)) return precio;
  }
  const clave = `nucleo_${modo}_${condicion.plan}_${condicion.periodicidad}_v${version}_${condicion.monto}`;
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
        product: await productoDeOferta(stripe, condicion, modo),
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
 * @param {Modo} modo @param {string|undefined} piloto @param {boolean} verificar */
async function publicar(db, stripe, condicion, modo, piloto, verificar) {
  const scope = [condicion.plan_id, condicion.periodicidad, modo];
  const actual = await db.query(
    `SELECT id, version, precio_externo, importe_base_centavos, impuesto_centavos, monto_centavos
     FROM oferta_suscripcion WHERE plan_id=$1 AND periodicidad=$2 AND moneda='MXN'
       AND proveedor='stripe' AND entorno=$3 AND vigente_hasta IS NULL`,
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
       WHERE plan_id=$1 AND periodicidad=$2 AND moneda='MXN' AND proveedor='stripe' AND entorno=$3`,
          scope,
        )
      ).rows[0].version;
  const precio = conservar
    ? await stripe.prices.retrieve(vigente.precio_externo)
    : await precioDeOferta(stripe, condicion, version, modo, piloto);
  if (!coincide(precio, condicion, modo))
    throw new ErrorCatalogo(
      `Revisa el precio de ${condicion.nombre} ${condicion.periodicidad} en Stripe.`,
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
       VALUES ($1,$2,'stripe',$3,'MXN',$4,$5,$6,$7,$8,$9)`,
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

/** @param {string | undefined} valor */
function urlDesplegada(valor) {
  try {
    const url = new URL(valor ?? '');
    const rol = decodeURIComponent(url.username);
    if (
      ['postgres:', 'postgresql:'].includes(url.protocol) &&
      ['nucleo_prod', 'postgres'].includes(url.pathname.slice(1)) &&
      (rol === 'nucleo_migrator' || /^nucleo_migrator\.[a-z0-9]+$/.test(rol)) &&
      url.hostname &&
      url.password &&
      !url.search &&
      !url.hash &&
      (!url.port || url.port === '5432')
    )
      return url;
  } catch {
    // El error de la URL puede contener credenciales.
  }
  throw new ErrorCatalogo(
    'Configura DATABASE_MIGRATION_URL del migrador en modo sesión y puerto 5432.',
  );
}

async function ejecutar() {
  const args = process.argv.slice(2);
  const desplegado = args.includes('--desplegado');
  const verificar = args.includes('--verificar');
  if (
    args.length !== new Set(args).size ||
    args.some((arg) => !['--desplegado', '--verificar'].includes(arg))
  )
    throw new ErrorCatalogo('Usa pnpm stripe:publicar-ofertas [--desplegado] [--verificar].');
  const local = desplegado ? {} : await cargarEntornoLocal();
  const modo = desplegado ? process.env.STRIPE_MODO : 'prueba';
  if (modo !== 'prueba' && modo !== 'produccion')
    throw new ErrorCatalogo(
      'Define STRIPE_MODO como prueba o produccion al publicar en un servidor.',
    );
  if (modo === 'produccion' && verificar)
    throw new ErrorCatalogo('La verificación con sesiones de Checkout se ejecuta en el sandbox.');
  const clave = desplegado
    ? process.env.STRIPE_CATALOGO_API_KEY
    : (process.env.STRIPE_API_KEY ?? local.STRIPE_API_KEY);
  const prefijo = modo === 'produccion' ? 'live' : 'test';
  if (!clave || !new RegExp(`^(sk|rk)_${prefijo}_[A-Za-z0-9]{8,200}$`).test(clave))
    throw new ErrorCatalogo(
      'Configura una clave de Stripe que corresponda al modo de publicación.',
    );
  const stripe = new Stripe(clave, { timeout: 8000, maxNetworkRetries: 1 });
  const url = desplegado
    ? urlDesplegada(process.env.DATABASE_MIGRATION_URL)
    : validarUrlLocal(local.DATABASE_MIGRATION_URL, 'nucleo_migrator', 'nucleo_dev');
  const db = new pg.Client({
    connectionString: url.href,
    connectionTimeoutMillis: 5000,
    ssl: desplegado && url.hostname !== 'db',
  });
  await db.connect();
  try {
    await db.query('BEGIN');
    await db.query("SET LOCAL timezone = 'UTC'");
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      'nucleo:publicar-ofertas-' + modo,
    ]);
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
    for (const condicion of condiciones) {
      const piloto =
        local.STRIPE_INICIO_MONTO_CENTAVOS === String(condicion.monto)
          ? local.STRIPE_INICIO_PRECIO_ID
          : undefined;
      resultado.push(await publicar(db, stripe, condicion, modo, piloto, verificar));
    }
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
      : 'No se pudo publicar el catálogo. Revisa la conexión, el modo y los permisos de Stripe.';
  process.stderr.write(mensaje + '\n');
  process.exitCode = 1;
});
