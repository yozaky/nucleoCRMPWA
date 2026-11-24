import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeEach, test } from 'node:test';
import {
  ConfigService,
  app,
  cliente,
  cuentaVerificada,
  empresaDelCorreo,
  origen,
  post,
  proveedoresPrueba,
} from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';

const requireApi = createRequire(new URL('../apps/api/package.json', import.meta.url));
/** @type {typeof import('../apps/api/node_modules/stripe/cjs/stripe.cjs.node.js')} */
const Stripe = requireApi('stripe');
/** @type {typeof import('../apps/api/src/facturacion/stripe.service.js')} */
const { StripeService } = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/facturacion/stripe.service.js')).href
);
const precio = 'price_PruebaInicioMensual';
const secreto = 'whsec_FirmaSinteticaNucleo';
const clave = 'sk_test_ClaveSinteticaNucleo';
const config = new ConfigService({
  STRIPE_API_KEY: clave,
  STRIPE_WEBHOOK_SECRET: secreto,
  STRIPE_INICIO_PRECIO_ID: precio,
  STRIPE_INICIO_MONTO_CENTAVOS: '23084',
  APP_ORIGIN: 'http://localhost:8100',
});

/** @type {Record<string, string>} */
let metadata;
/** @type {string[]} */
let clavesCheckout;
let cancelada = false;
let inicio = 0;
let fin = 0;
const checkoutId = 'cs_test_sintetico';
const clienteId = 'cus_sintetico';
const suscripcionId = 'sub_sintetica';
const facturaInicial = 'in_inicial';
const facturaRenovada = 'in_renovada';
const enlace = 'https://checkout.stripe.com/c/pay/cs_test_sintetico';

function checkout(pagado = false) {
  return {
    id: checkoutId,
    livemode: false,
    mode: 'subscription',
    currency: 'mxn',
    amount_total: 23084,
    client_reference_id: metadata['nucleo_intento'],
    metadata,
    status: pagado ? 'complete' : 'open',
    url: pagado ? null : enlace,
    payment_status: pagado ? 'paid' : 'unpaid',
    customer: pagado ? clienteId : null,
    subscription: pagado ? suscripcionId : null,
    invoice: pagado ? facturaInicial : null,
  };
}

/** @param {string} id */
function factura(id) {
  const renovación = id === facturaRenovada;
  const monto = id === 'in_monto_incorrecto' ? 100 : 23084;
  return {
    id,
    metadata: {},
    livemode: false,
    status: 'paid',
    currency: 'mxn',
    billing_reason: renovación ? 'subscription_cycle' : 'subscription_create',
    collection_method: 'charge_automatically',
    customer: clienteId,
    created: inicio,
    status_transitions: { paid_at: inicio },
    parent: { subscription_details: { metadata, subscription: suscripcionId } },
    amount_paid: monto,
    total: monto,
    lines: {
      has_more: false,
      data: [
        {
          amount: monto,
          quantity: 1,
          pricing: { price_details: { price: precio } },
          period: { start: inicio, end: renovación ? fin + 30 * 86400 : fin },
        },
      ],
    },
  };
}

/** @param {string | URL | Request} input @param {RequestInit} [init] */
async function stripeSimulado(input, init) {
  const url = new URL(input instanceof Request ? input.url : input);
  const cuerpo = new URLSearchParams(String(init?.body ?? ''));
  let objeto;
  if (url.pathname === `/v1/prices/${precio}`) {
    objeto = {
      id: precio,
      livemode: false,
      active: true,
      currency: 'mxn',
      unit_amount: 23084,
      billing_scheme: 'per_unit',
      recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' },
    };
  } else if (url.pathname === '/v1/checkout/sessions' && init?.method === 'POST') {
    assert.equal(cuerpo.get('allowed_payment_method_types[0]'), 'card');
    assert.equal(cuerpo.get('line_items[0][price]'), precio);
    assert.equal(cuerpo.get('success_url'), 'http://localhost:8100/ajustes/plan?pago=enviado');
    metadata = {
      nucleo_empresa: cuerpo.get('metadata[nucleo_empresa]') ?? '',
      nucleo_intento: cuerpo.get('metadata[nucleo_intento]') ?? '',
    };
    assert.equal(
      cuerpo.get('subscription_data[metadata][nucleo_intento]'),
      metadata['nucleo_intento'],
    );
    const claveCheckout = new Headers(init.headers).get('idempotency-key');
    assert.ok(claveCheckout);
    clavesCheckout.push(claveCheckout);
    objeto = checkout();
  } else if (url.pathname === `/v1/checkout/sessions/${checkoutId}`) {
    objeto = checkout();
  } else if (
    url.pathname === '/v1/checkout/sessions' &&
    url.searchParams.get('subscription') === suscripcionId
  ) {
    objeto = { data: [checkout(true)], has_more: false };
  } else if (url.pathname.startsWith('/v1/invoices/')) {
    objeto = factura(url.pathname.split('/').at(-1) ?? '');
  } else if (url.pathname === `/v1/subscriptions/${suscripcionId}`) {
    if (init?.method === 'POST') {
      assert.equal(cuerpo.get('cancel_at_period_end'), 'true');
      cancelada = true;
    }
    objeto = {
      id: suscripcionId,
      livemode: false,
      metadata,
      customer: clienteId,
      status: 'active',
      cancel_at_period_end: cancelada,
    };
  } else {
    assert.fail(`Ruta inesperada de la prueba: ${url.pathname}`);
  }
  return Response.json(objeto);
}

const stripe = new Stripe(clave, { httpClient: Stripe.createFetchHttpClient(stripeSimulado) });
const adaptador = new StripeService(config);
Object.defineProperty(adaptador, 'api', { value: stripe });
proveedoresPrueba.set(StripeService, adaptador);
beforeEach(() => {
  metadata = {};
  clavesCheckout = [];
  cancelada = false;
  inicio = Math.floor(Date.now() / 1000) - 60;
  fin = inicio + 30 * 86400;
});

/** @param {string} tipo @param {object} objeto @param {{alterado?: boolean, real?: boolean}} opciones */
function evento(tipo, objeto, opciones = {}) {
  const payload = JSON.stringify(
    { type: tipo, livemode: opciones.real ?? false, data: { object: objeto } },
    null,
    2,
  );
  return fetch(`${origen.replace(/auth$/, '')}facturacion/webhooks/stripe`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Stripe-Signature': stripe.webhooks.generateTestHeaderString({ payload, secret: secreto }),
    },
    body: opciones.alterado ? payload + ' ' : payload,
  });
}

async function dueno() {
  const datos = await cuentaVerificada();
  const acceso = await post('login', { correo: datos.correo, password: datos.password });
  assert.equal(acceso.status, 200);
  /** @type {{access_token: string}} */
  const { access_token: token } = await acceso.json();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  return { token, datos, cuenta };
}

/** @param {string} token @param {string} ruta @param {unknown} [body] @param {boolean} [nativo] */
function api(token, ruta, body, nativo) {
  return fetch(`${origen.replace(/auth$/, '')}empresa/suscripcion${ruta}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(nativo ? { 'X-Client': 'native' } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

/** @param {string} empresa @param {string} sql @param {unknown[]} args */
async function enEmpresa(empresa, sql, args = []) {
  await cliente.query('BEGIN');
  try {
    await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [empresa]);
    const datos = await cliente.query(sql, args);
    await cliente.query('COMMIT');
    return datos.rows;
  } catch (err) {
    await cliente.query('ROLLBACK');
    throw err;
  }
}

test('vincula el checkout a la sesión y acredita cada factura confirmada una vez', async () => {
  const comprador = await dueno();
  const ajeno = await dueno();
  const { token, cuenta, datos } = comprador;
  const base = '/pago';
  assert.equal((await api(token, base + '/checkout', {})).status, 403);
  assert.equal(
    (await api(token, base + '/autorizar', { password: 'Otra frase sintética' })).status,
    403,
  );
  assert.deepEqual(await (await api(token, base, undefined, true)).json(), {
    estado: 'no_disponible',
  });
  assert.deepEqual(await (await api(token, base)).json(), {
    estado: 'disponible',
    monto_centavos: 23084,
  });
  assert.equal((await api(token, base + '/autorizar', { password: datos.password })).status, 204);
  assert.equal((await api(ajeno.token, base + '/checkout', {})).status, 403);
  assert.equal((await enEmpresa(ajeno.cuenta.id, 'SELECT id FROM intento_pago_stripe')).length, 0);
  const acceso2 = await post('login', { correo: datos.correo, password: datos.password });
  assert.equal(acceso2.status, 200);
  assert.equal(
    (await api((await acceso2.json()).access_token, base + '/checkout', {})).status,
    403,
  );
  const solicitudes = await Promise.all([
    api(token, base + '/checkout', {}),
    api(token, base + '/checkout', {}),
  ]);
  for (const solicitud of solicitudes) {
    assert.equal(solicitud.status, 200, await solicitud.clone().text());
    assert.deepEqual(await solicitud.json(), { url: enlace });
  }
  assert.deepEqual([...new Set(clavesCheckout)], [`nucleo:checkout:${metadata['nucleo_intento']}`]);
  assert.equal((await (await api(token, '')).json()).plan.clave, 'gratis');
  assert.equal(
    (await evento('invoice.payment_succeeded', factura(facturaInicial), { alterado: true })).status,
    400,
  );
  assert.equal(
    (await evento('invoice.payment_succeeded', factura(facturaInicial), { real: true })).status,
    400,
  );
  assert.equal((await evento('invoice.payment_succeeded', factura(facturaRenovada))).status, 500);
  assert.equal((await evento('invoice.payment_failed', factura(facturaInicial))).status, 204);
  assert.equal(
    (await evento('invoice.payment_succeeded', factura('in_monto_incorrecto'))).status,
    409,
  );
  assert.equal((await (await api(token, '')).json()).plan.clave, 'gratis');
  app.get(ConfigService).set('OPERADORES_PLANES_IDS', [cuenta.usuario_id]);
  const manual = await fetch(`${origen.replace(/auth$/, '')}admin/cambiar-plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      empresa_id: cuenta.id,
      plan_clave: 'negocio',
      motivo: 'Cambio de plan sintético',
    }),
  });
  assert.equal(manual.status, 409);
  const entregas = await Promise.all([
    evento('invoice.payment_succeeded', factura(facturaInicial)),
    evento('invoice.payment_succeeded', factura(facturaInicial)),
  ]);
  for (const respuesta of entregas) assert.equal(respuesta.status, 204, await respuesta.text());
  assert.equal((await (await api(token, '')).json()).plan.clave, 'inicio');
  assert.equal((await (await api(ajeno.token, '')).json()).plan.clave, 'gratis');
  assert.deepEqual(await (await api(token, base)).json(), { estado: 'activa' });
  assert.equal((await evento('invoice.payment_succeeded', factura(facturaRenovada))).status, 204);
  assert.equal((await evento('invoice.payment_succeeded', factura(facturaInicial))).status, 204);
  const cobros = await enEmpresa(
    cuenta.id,
    'SELECT referencia_externa, monto::text FROM cobro_suscripcion ORDER BY referencia_externa',
  );
  assert.deepEqual(cobros, [
    { referencia_externa: facturaInicial, monto: '230.84' },
    { referencia_externa: facturaRenovada, monto: '230.84' },
  ]);
  const vigencia = (await (await api(token, '')).json()).suscripcion.periodo_actual_fin;
  assert.equal(vigencia, new Date((fin + 30 * 86400) * 1000).toISOString());
  assert.equal(
    (await api(token, base + '/cancelar-renovacion', { password: datos.password })).status,
    204,
  );
  assert.deepEqual(await (await api(token, base)).json(), { estado: 'termina' });
  assert.equal((await (await api(token, '')).json()).plan.clave, 'inicio');
  await enEmpresa(
    cuenta.id,
    `UPDATE suscripcion SET
      inicio_en = CASE WHEN proveedor_pago = 'stripe'
        THEN clock_timestamp() - interval '2 minutes' ELSE clock_timestamp() - interval '3 minutes' END,
      periodo_actual_fin = CASE WHEN proveedor_pago = 'stripe'
        THEN clock_timestamp() - interval '1 minute' END`,
  );
  const regreso = await (await api(token, '')).json();
  assert.equal(regreso.plan.clave, 'gratis');
  assert.equal(regreso.estado_efectivo, 'cancelada');
});

test('un Vendedor no puede autorizar ni abrir el checkout', async () => {
  const { cuenta, datos } = await dueno();
  await enEmpresa(
    cuenta.id,
    "UPDATE membresia SET rol_id = (SELECT id FROM rol WHERE empresa_id IS NULL AND clave = 'vendedor') WHERE id = $1",
    [cuenta.membresia_id],
  );
  const acceso = await post('login', { correo: datos.correo, password: datos.password });
  assert.equal(acceso.status, 200);
  const { access_token: token } = await acceso.json();
  assert.deepEqual(await (await api(token, '/pago')).json(), { estado: 'no_disponible' });
  assert.equal((await api(token, '/pago/autorizar', { password: datos.password })).status, 403);
  assert.equal((await api(token, '/pago/checkout', {})).status, 403);
});
