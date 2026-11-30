import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeEach } from 'node:test';
import { ConfigService, origen, proveedoresPrueba } from './auth-fixture.mjs';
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

/** @param {boolean} permiteAltas */
export function configurarAltas(permiteAltas) {
  config.set('STRIPE_NUEVAS_ALTAS', permiteAltas);
}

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
    assert.equal(url.searchParams.has('status'), false);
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
  configurarAltas(true);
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

export { metadata, clavesCheckout, fin, enlace, facturaInicial, facturaRenovada, evento, factura };
