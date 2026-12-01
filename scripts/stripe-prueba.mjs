import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach } from 'node:test';
import pg from 'pg';
import { app, ConfigService, origen, proveedoresPrueba } from './auth-fixture.mjs';
import { cargarEntornoLocal, RAIZ_REPOSITORIO, validarUrlLocal } from './db-local.mjs';

const requireApi = createRequire(new URL('../apps/api/package.json', import.meta.url));
/** @type {typeof import('../apps/api/node_modules/stripe/cjs/stripe.cjs.node.js')} */
const Stripe = requireApi('stripe');
/** @type {typeof import('../apps/api/src/facturacion/stripe.service.js')} */
const { StripeService } = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/facturacion/stripe.service.js')).href
);
/** @type {typeof import('../apps/api/src/facturacion/facturacion.service.js')} */
const { FacturacionService } = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/facturacion/facturacion.service.js'))
    .href
);
/** @type {typeof import('../apps/api/src/facturacion/bandeja-stripe.service.js')} */
const { BandejaStripeService } = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/facturacion/bandeja-stripe.service.js'))
    .href
);
/** @type {typeof import('../apps/api/src/facturacion/facturacion.worker.js')} */
const { FacturacionWorker } = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/facturacion/facturacion.worker.js')).href
);
/** @type {typeof import('../apps/api/src/jobs/cola-jobs.service.js')} */
const { ColaJobsService } = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/jobs/cola-jobs.service.js')).href
);
const precio = 'price_PruebaInicioMensual';
/** @type {{ id: string, monto: number, intervalo: 'month'|'year' }} */
let ofertaStripe = { id: precio, monto: 23084, intervalo: 'month' };
const secreto = 'whsec_FirmaSinteticaNucleo';
const clave = 'sk_test_ClaveSinteticaNucleo';
const config = new ConfigService({
  STRIPE_API_KEY: clave,
  STRIPE_WEBHOOK_SECRET: secreto,
  STRIPE_INICIO_PRECIO_ID: precio,
  STRIPE_INICIO_MONTO_CENTAVOS: '23084',
  APP_ORIGIN: 'http://localhost:8100',
});
config.skipProcessEnv = true;

/** @param {boolean} permiteAltas */
export function configurarAltas(permiteAltas) {
  config.set('STRIPE_NUEVAS_ALTAS', permiteAltas);
}

/** @param {string} id @param {number} monto @param {'month'|'year'} intervalo */
export function configurarOfertaStripe(id, monto, intervalo) {
  ofertaStripe = { id, monto, intervalo };
  fin = inicio + (intervalo === 'year' ? 365 : 30) * 86400;
}

/** @type {Record<string, string>} */
let metadata;
/** @type {string[]} */
let clavesCheckout;
let cancelada = false;
let inicio = 0;
let fin = 0;
/** @type {{ precio: string; monto: number; inicio: number; fin: number }} */
let periodoContratado;
/** @type {{ start_date: number; end_date: number; items: {price: string; quantity: number; discounts: []}[]; discounts: []; add_invoice_items: []; metadata: Record<string, string>; proration_behavior: string }[]} */
let fasesPrograma;
/** @type {Record<string, string>} */
let metadataPrograma;
let creadoPrograma = false;
let canceladoPrograma = false;
let perdidaRespuesta = false;
export let actualizacionesPrograma = 0;
export let actualizacionesTarjeta = 0;
let portalSeguro = true;
let tarjetaCliente = '';
let tarjetaContrato = '';
/** @type {Record<string, string>} */
let metadataCliente;
const portalConfig = 'bpc_PortalSintetico';
export const enlacePortal = 'https://billing.stripe.com/p/session/test_sintetico';
/** @typedef {{ motivo?: 'subscription_update'; cambio?: string; plazo?: number;
 *   usarOferta?: boolean; facturaId?: string }} DatosRenovacion */
/** @type {({ desde: number; pagada: boolean } & DatosRenovacion) | undefined} */
let renovacionEnCurso;
/** @type {'ausente'|'open'|'complete'|'expired'} */
let estadoConciliacion = 'ausente';
let masSesiones = false;
let reembolsado = 0;
let reembolsoSolicitado = 0;
/** @type {'won'|'lost'} */
let disputaResuelta = 'won';
let checkoutId = 'cs_test_sintetico';
let modoReal = false;
export const clienteId = 'cus_sintetico';
const suscripcionId = 'sub_sintetica';
const programaId = 'sub_sched_sintetico';
const facturaInicial = 'in_inicial';
const facturaRenovada = 'in_renovada';
const cargoReversion = 'ch_sintetico';
const reembolsoReversion = 're_sintetico';
const disputaReversion = 'du_sintetica';
const intentoDelCargo = 'pi_sintetico';
let enlace = 'https://checkout.stripe.com/c/pay/cs_test_sintetico';
const idsEvento = new Set();

/** @param {number} desde @param {boolean} pagada
 * @param {DatosRenovacion} [opciones] */
export function configurarRenovacionStripe(desde, pagada, opciones) {
  renovacionEnCurso = { desde, pagada, ...opciones };
}

/** @param {number} timestamp */
export function fijarFinStripe(timestamp) {
  fin = timestamp;
}

export function perderRespuestaProgramacion() {
  perdidaRespuesta = true;
}

/** @param {boolean} habilitado @param {boolean} [seguro] */
export function configurarPortalStripe(habilitado, seguro = true) {
  config.set('STRIPE_PORTAL_CONFIG_ID', habilitado ? portalConfig : '');
  portalSeguro = seguro;
}

/** @param {string} id */
export function tarjetaNuevaStripe(id) {
  tarjetaCliente = id;
}

function programa() {
  return {
    id: programaId,
    livemode: modoReal,
    status: 'active',
    subscription: suscripcionId,
    customer: clienteId,
    metadata: metadataPrograma,
    end_behavior: canceladoPrograma ? 'cancel' : 'release',
    current_phase: { start_date: periodoContratado.inicio, end_date: periodoContratado.fin },
    phases: fasesPrograma,
    default_settings: { default_payment_method: null },
  };
}

/** @param {'ausente'|'open'|'complete'|'expired'} estado @param {boolean} [mas] */
export function configurarConciliacionStripe(estado, mas = false) {
  estadoConciliacion = estado;
  masSesiones = mas;
}

/** @param {{confirmado?: number, solicitado?: number, disputa?: 'won'|'lost'}} opciones */
export function configurarReversionStripe(opciones) {
  reembolsado = opciones.confirmado ?? 0;
  reembolsoSolicitado = opciones.solicitado ?? reembolsado;
  disputaResuelta = opciones.disputa ?? 'won';
}

/** @template T @param {(cliente: pg.Client) => Promise<T>} consulta */
async function consultarBandeja(consulta) {
  const entorno = await cargarEntornoLocal();
  const url = validarUrlLocal(entorno.DATABASE_MIGRATION_URL, 'nucleo_migrator', 'nucleo_dev');
  url.pathname = '/nucleo_test';
  const cliente = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 5000 });
  try {
    await cliente.connect();
    return await consulta(cliente);
  } finally {
    await cliente.end();
  }
}

/** @param {string} id */
export async function leerEventoStripe(id) {
  return consultarBandeja(async (cliente) => {
    const resultado = await cliente.query(
      'SELECT id, tipo, referencia, procesado_en IS NOT NULL AS procesado FROM nucleo_jobs.evento_facturacion_stripe WHERE id = $1',
      [id],
    );
    return resultado.rows;
  });
}

/** @param {string} id */
export function adelantarReintentoStripe(id) {
  return consultarBandeja((cliente) =>
    cliente.query(
      `UPDATE nucleo_jobs.evento_facturacion_stripe
      SET reintentar_en = clock_timestamp() - interval '1 second',
        reclamado_hasta = CASE WHEN llave_reclamo IS NOT NULL THEN clock_timestamp() ELSE NULL END
      WHERE id = $1`,
      [id],
    ),
  );
}

export function bandejaStripePrueba() {
  return app.get(BandejaStripeService);
}

export function procesarBandejaStripe() {
  return app.get(FacturacionService).procesarBandeja();
}

export async function iniciarWorkerStripePrueba() {
  const worker = new FacturacionWorker(
    app.get(ColaJobsService),
    app.get(FacturacionService),
    app.get(StripeService),
  );
  await worker.onModuleInit();
  return worker;
}

afterEach(async () => {
  if (idsEvento.size === 0) return;
  await consultarBandeja((cliente) =>
    cliente.query('DELETE FROM nucleo_jobs.evento_facturacion_stripe WHERE id = ANY($1::text[])', [
      [...idsEvento],
    ]),
  );
  idsEvento.clear();
});

function checkout(pagado = false) {
  return {
    id: checkoutId,
    livemode: modoReal,
    mode: 'subscription',
    currency: 'mxn',
    amount_total: periodoContratado.monto,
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
  const renovación = id === (renovacionEnCurso?.facturaId ?? facturaRenovada);
  const ciclo = renovación ? renovacionEnCurso : undefined;
  const fallida = ciclo?.pagada === false;
  const precio = ciclo?.usarOferta ? ofertaStripe.id : periodoContratado.precio;
  const monto =
    id === 'in_monto_incorrecto'
      ? 100
      : ciclo?.usarOferta
        ? ofertaStripe.monto
        : periodoContratado.monto;
  return {
    id,
    metadata: {},
    livemode: modoReal,
    status: fallida ? 'open' : 'paid',
    attempted: true,
    currency: 'mxn',
    billing_reason: renovación ? (ciclo?.motivo ?? 'subscription_cycle') : 'subscription_create',
    collection_method: 'charge_automatically',
    customer: clienteId,
    created: inicio,
    status_transitions: { paid_at: inicio },
    parent: {
      subscription_details: {
        metadata: ciclo?.cambio ? { ...metadata, nucleo_cambio: ciclo.cambio } : metadata,
        subscription: suscripcionId,
      },
    },
    amount_paid: fallida ? 0 : monto,
    amount_remaining: fallida ? monto : 0,
    total: monto,
    lines: {
      has_more: false,
      data: [
        {
          amount: monto,
          quantity: 1,
          pricing: { price_details: { price: precio } },
          period: {
            start: ciclo?.desde ?? inicio,
            end: ciclo
              ? ciclo.desde + (ciclo.plazo ?? 30) * 86400
              : renovación
                ? periodoContratado.fin + 30 * 86400
                : periodoContratado.fin,
          },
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
  if (url.pathname === `/v1/prices/${ofertaStripe.id}`) {
    objeto = {
      id: ofertaStripe.id,
      livemode: modoReal,
      active: true,
      currency: 'mxn',
      unit_amount: ofertaStripe.monto,
      billing_scheme: 'per_unit',
      recurring: { interval: ofertaStripe.intervalo, interval_count: 1, usage_type: 'licensed' },
    };
  } else if (url.pathname === '/v1/checkout/sessions' && init?.method === 'POST') {
    assert.equal(cuerpo.get('allowed_payment_method_types[0]'), 'card');
    assert.equal(cuerpo.get('line_items[0][price]'), ofertaStripe.id);
    assert.equal(cuerpo.get('success_url'), 'http://localhost:8100/ajustes/plan?pago=enviado');
    periodoContratado = { precio: ofertaStripe.id, monto: ofertaStripe.monto, inicio, fin };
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
  } else if (modoReal && url.pathname === '/v1/checkout/sessions/cs_live_expirado') {
    objeto = { ...checkout(), id: 'cs_live_expirado', metadata: {}, status: 'expired' };
  } else if (url.pathname === `/v1/checkout/sessions/${checkoutId}`) {
    objeto = {
      ...checkout(estadoConciliacion === 'complete'),
      status: estadoConciliacion === 'ausente' ? 'open' : estadoConciliacion,
    };
  } else if (
    url.pathname === '/v1/checkout/sessions' &&
    url.searchParams.get('subscription') === suscripcionId
  ) {
    assert.equal(url.searchParams.has('status'), false);
    objeto = { data: [checkout(true)], has_more: false };
  } else if (url.pathname === '/v1/checkout/sessions' && url.searchParams.has('created[gte]')) {
    assert.equal(url.searchParams.get('limit'), '100');
    assert.ok(url.searchParams.get('created[lte]'));
    objeto = {
      data:
        estadoConciliacion === 'ausente'
          ? []
          : [{ ...checkout(estadoConciliacion === 'complete'), status: estadoConciliacion }],
      has_more: masSesiones,
    };
  } else if (url.pathname.startsWith('/v1/invoices/')) {
    objeto = factura(url.pathname.split('/').at(-1) ?? '');
  } else if (url.pathname === `/v1/charges/${cargoReversion}`) {
    objeto = {
      id: cargoReversion,
      livemode: modoReal,
      customer: clienteId,
      payment_intent: intentoDelCargo,
      status: 'succeeded',
      captured: true,
      currency: 'mxn',
      amount_captured: 23084,
      amount_refunded: reembolsoSolicitado,
      refunded: reembolsoSolicitado === 23084,
    };
  } else if (url.pathname === `/v1/disputes/${disputaReversion}`) {
    objeto = {
      id: disputaReversion,
      livemode: modoReal,
      status: disputaResuelta,
      currency: 'mxn',
      amount: 19000,
      charge: cargoReversion,
      payment_intent: intentoDelCargo,
    };
  } else if (url.pathname === `/v1/refunds/${reembolsoReversion}`) {
    objeto = {
      id: reembolsoReversion,
      charge: cargoReversion,
      status: reembolsado === reembolsoSolicitado ? 'succeeded' : 'pending',
    };
  } else if (url.pathname === '/v1/refunds' && url.searchParams.get('charge') === cargoReversion) {
    objeto = {
      has_more: false,
      data: [
        ...(reembolsado > 0
          ? [{ charge: cargoReversion, currency: 'mxn', amount: reembolsado, status: 'succeeded' }]
          : []),
        ...(reembolsoSolicitado > reembolsado
          ? [
              {
                charge: cargoReversion,
                currency: 'mxn',
                amount: reembolsoSolicitado - reembolsado,
                status: 'pending',
              },
            ]
          : []),
      ],
    };
  } else if (url.pathname === '/v1/invoice_payments') {
    assert.equal(url.searchParams.get('payment[payment_intent]'), intentoDelCargo);
    assert.equal(url.searchParams.get('payment[type]'), 'payment_intent');
    assert.equal(url.searchParams.get('status'), 'paid');
    objeto = {
      has_more: false,
      data: [
        {
          invoice: facturaInicial,
          livemode: modoReal,
          status: 'paid',
          currency: 'mxn',
          amount_paid: 23084,
          payment: { type: 'payment_intent', payment_intent: intentoDelCargo },
        },
      ],
    };
  } else if (url.pathname === `/v1/billing_portal/configurations/${portalConfig}`) {
    objeto = {
      id: portalConfig,
      active: true,
      livemode: modoReal,
      login_page: { enabled: false },
      features: {
        customer_update: { enabled: false },
        payment_method_update: { enabled: true },
        subscription_cancel: { enabled: !portalSeguro },
        subscription_update: { enabled: false },
        subscription_pause: { enabled: false },
      },
    };
  } else if (url.pathname === `/v1/customers/${clienteId}`) {
    if (init?.method === 'POST') {
      const empresa = cuerpo.get('metadata[nucleo_empresa]');
      const intento = cuerpo.get('metadata[nucleo_intento]');
      assert.ok(empresa && intento);
      assert.deepEqual({ nucleo_empresa: empresa, nucleo_intento: intento }, metadata);
      metadataCliente = { ...metadata };
    }
    objeto = {
      id: clienteId,
      livemode: modoReal,
      metadata: metadataCliente,
      invoice_settings: {
        default_payment_method: tarjetaCliente
          ? { id: tarjetaCliente, type: 'card', livemode: modoReal, customer: clienteId }
          : null,
      },
    };
  } else if (url.pathname === '/v1/billing_portal/sessions' && init?.method === 'POST') {
    assert.equal(cuerpo.get('customer'), clienteId);
    assert.equal(cuerpo.get('configuration'), portalConfig);
    assert.equal(cuerpo.get('flow_data[type]'), 'payment_method_update');
    assert.equal(
      cuerpo.get('flow_data[after_completion][redirect][return_url]'),
      'http://localhost:8100/ajustes/plan',
    );
    objeto = {
      configuration: portalConfig,
      customer: clienteId,
      livemode: modoReal,
      url: enlacePortal,
    };
  } else if (url.pathname === '/v1/subscription_schedules' && init?.method === 'POST') {
    assert.equal(cuerpo.get('from_subscription'), suscripcionId);
    const clave = new Headers(init.headers).get('idempotency-key');
    assert.match(clave ?? '', /^nucleo:cambio:crear:/);
    assert.equal(creadoPrograma, false);
    creadoPrograma = true;
    fasesPrograma = [
      {
        start_date: periodoContratado.inicio,
        end_date: periodoContratado.fin,
        items: [{ price: periodoContratado.precio, quantity: 1, discounts: [] }],
        discounts: [],
        add_invoice_items: [],
        metadata: {},
        proration_behavior: 'none',
      },
    ];
    objeto = programa();
  } else if (url.pathname === `/v1/subscription_schedules/${programaId}`) {
    if (init?.method === 'POST') {
      assert.equal(cuerpo.get('proration_behavior'), 'none');
      assert.equal(cuerpo.get('phases[0][proration_behavior]'), 'none');
      assert.equal(cuerpo.get('phases[0][items][0][price]'), periodoContratado.precio);
      assert.equal(cuerpo.get('phases[0][end_date]'), String(periodoContratado.fin));
      const [actual] = fasesPrograma;
      assert.ok(actual);
      canceladoPrograma = cuerpo.get('end_behavior') === 'cancel';
      actualizacionesPrograma++;
      if (canceladoPrograma) {
        assert.equal(cuerpo.has('phases[1][start_date]'), false);
        fasesPrograma = [actual];
      } else {
        assert.equal(cuerpo.get('end_behavior'), 'release');
        assert.equal(cuerpo.get('phases[1][proration_behavior]'), 'none');
        assert.equal(cuerpo.get('phases[1][start_date]'), String(periodoContratado.fin));
        assert.equal(cuerpo.get('phases[1][duration][interval_count]'), '1');
        const duracion = cuerpo.get('phases[1][duration][interval]');
        assert.equal(duracion, ofertaStripe.intervalo);
        const cambio = cuerpo.get('metadata[nucleo_cambio]');
        assert.ok(cambio);
        assert.equal(cuerpo.get('phases[1][metadata][nucleo_cambio]'), cambio);
        const precioNuevo = cuerpo.get('phases[1][items][0][price]');
        assert.ok(precioNuevo);
        metadataPrograma = { ...metadata, nucleo_cambio: cambio };
        fasesPrograma = [
          actual,
          {
            start_date: actual.end_date,
            end_date: actual.end_date + (duracion === 'year' ? 365 : 30) * 86400,
            items: [{ price: precioNuevo, quantity: 1, discounts: [] }],
            discounts: [],
            add_invoice_items: [],
            metadata: metadataPrograma,
            proration_behavior: 'none',
          },
        ];
      }
      if (perdidaRespuesta) {
        perdidaRespuesta = false;
        return Response.json({ error: { message: 'Respuesta perdida' } }, { status: 500 });
      }
    }
    objeto = programa();
  } else if (url.pathname === `/v1/subscriptions/${suscripcionId}`) {
    if (init?.method === 'POST') {
      if (cuerpo.has('default_payment_method')) {
        assert.equal(cuerpo.get('default_payment_method'), tarjetaCliente);
        tarjetaContrato = tarjetaCliente;
        actualizacionesTarjeta++;
      } else {
        assert.equal(cuerpo.get('cancel_at_period_end'), 'true');
        cancelada = true;
      }
    }
    objeto = {
      id: suscripcionId,
      livemode: modoReal,
      metadata,
      customer: clienteId,
      status: renovacionEnCurso?.pagada === false ? 'past_due' : 'active',
      cancel_at_period_end: cancelada,
      default_payment_method: tarjetaContrato || null,
      schedule: creadoPrograma ? programaId : null,
      items: {
        has_more: false,
        data: [
          {
            quantity: 1,
            price: { id: periodoContratado.precio },
            current_period_end: periodoContratado.fin,
          },
        ],
      },
    };
  } else {
    assert.fail(`Ruta inesperada de la prueba: ${url.pathname}`);
  }
  return Response.json(objeto);
}

const stripe = new Stripe(clave, {
  maxNetworkRetries: 0,
  httpClient: Stripe.createFetchHttpClient(stripeSimulado),
});
const adaptador = new StripeService(config);
Object.defineProperty(adaptador, 'api', { value: stripe });
proveedoresPrueba.set(StripeService, adaptador);

/** @param {boolean} real */
function seleccionarModo(real) {
  modoReal = real;
  checkoutId = real ? 'cs_live_sintetico' : 'cs_test_sintetico';
  enlace = 'https://checkout.stripe.com/c/pay/' + checkoutId;
  Object.defineProperty(adaptador, 'esProduccion', { value: real });
  Object.defineProperty(adaptador, 'oferta', {
    value: real ? undefined : { precio_externo: precio, monto_centavos: 23084 },
  });
}

export function simularSandboxDesplegado() {
  const modoProceso = process.env.NODE_ENV;
  config.set('NODE_ENV', 'production');
  if (modoProceso === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = modoProceso;
  Object.defineProperty(adaptador, 'oferta', { value: undefined });
}

export function simularStripeReal() {
  seleccionarModo(true);
  config.set('STRIPE_NUEVAS_ALTAS', undefined);
}

beforeEach(() => {
  seleccionarModo(false);
  config.set('NODE_ENV', undefined);
  configurarAltas(true);
  configurarPortalStripe(false);
  actualizacionesTarjeta = 0;
  tarjetaCliente = '';
  tarjetaContrato = 'pm_TarjetaContratada';
  metadataCliente = {};
  metadata = {};
  clavesCheckout = [];
  cancelada = false;
  inicio = Math.floor(Date.now() / 1000) - 60;
  configurarOfertaStripe(precio, 23084, 'month');
  periodoContratado = { precio, monto: 23084, inicio, fin };
  creadoPrograma = false;
  canceladoPrograma = false;
  perdidaRespuesta = false;
  actualizacionesPrograma = 0;
  metadataPrograma = {};
  fasesPrograma = [];
  renovacionEnCurso = undefined;
  configurarConciliacionStripe('ausente');
  configurarReversionStripe({});
});

/** @param {string} tipo @param {object} objeto @param {{alterado?: boolean, real?: boolean, id?: string, anterior?: object}} opciones */
function evento(tipo, objeto, opciones = {}) {
  const id = opciones.id ?? 'evt_' + randomUUID().replaceAll('-', '');
  idsEvento.add(id);
  const payload = JSON.stringify(
    {
      id,
      type: tipo,
      livemode: opciones.real ?? false,
      data: {
        object: objeto,
        ...(opciones.anterior ? { previous_attributes: opciones.anterior } : {}),
      },
    },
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

export {
  metadata,
  clavesCheckout,
  fin,
  enlace,
  facturaInicial,
  facturaRenovada,
  evento,
  factura,
  cargoReversion,
  reembolsoReversion,
  disputaReversion,
};
