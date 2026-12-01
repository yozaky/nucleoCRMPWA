import assert from 'node:assert/strict';
import { test } from 'node:test';
import { opcionesStripe, proyectarEvento } from './stripe-operar.mjs';

const rutaWorker = new URL('../cloudflare-worker.ts', import.meta.url).href;
/** @type {{default: { fetch(request: Request, env: import('../cloudflare-worker.js').Env): Promise<Response> }}} */
const { default: proxy } = await import(rutaWorker);

test('la consola de Stripe admite solo las dos bases locales y acciones acotadas', () => {
  assert.deepEqual(opcionesStripe(['estado']), { accion: 'estado', base: 'nucleo_dev' });
  assert.deepEqual(opcionesStripe(['reintentar', 'evt_sintetico', '--test']), {
    accion: 'reintentar',
    base: 'nucleo_test',
    id: 'evt_sintetico',
  });
  for (const entrada of [
    ['estado', '--prod'],
    ['estado', '--test', '--test'],
    ['reintentar', 'in_sintetica'],
    ['intento', 'empresa_sintetica'],
    ['recuperar', 'evt_sintetico', 'postgres'],
  ])
    assert.throws(() => opcionesStripe(entrada), /Usa stripe:operar/);
});

test('recuperar un evento conserva solo las referencias de la cuenta de prueba', () => {
  const evento = {
    id: 'evt_sintetico',
    type: 'invoice.payment_succeeded',
    livemode: false,
    data: { object: { id: 'in_sintetica', correo: 'prueba@ejemplo.invalid' } },
  };
  assert.deepEqual(proyectarEvento(evento.id, evento), {
    id: 'evt_sintetico',
    tipo: 'invoice.payment_succeeded',
    referencia: 'in_sintetica',
  });
  for (const cambio of [
    { livemode: true },
    { account: 'acct_sintetica' },
    { id: 'evt_ajeno' },
    { type: 'customer.created' },
    { data: { object: {} } },
  ])
    assert.throws(() => proyectarEvento(evento.id, { ...evento, ...cambio }), /no corresponde/);
  const tarjeta = {
    ...evento,
    type: 'customer.updated',
    data: { object: { id: 'cus_sintetico' } },
  };
  assert.throws(() => proyectarEvento(evento.id, tarjeta), /no corresponde/);
  assert.deepEqual(
    proyectarEvento(evento.id, {
      ...tarjeta,
      data: {
        ...tarjeta.data,
        previous_attributes: { invoice_settings: { default_payment_method: null } },
      },
    }),
    { id: evento.id, tipo: 'customer.updated', referencia: 'cus_sintetico' },
  );
});

test('el Worker de Cloudflare reenvía el cuerpo exacto y la firma del webhook', async (t) => {
  const cuerpo = '{ "id": "evt_sintetico", "prueba": "Núcleo" }\n';
  const firma = 't=1234567890,v1=firma_sintetica';
  const ruta = '/api/v1/facturacion/webhooks/stripe';
  /** @type {typeof fetch} */
  const simularFetch = async (destino, opciones) => {
    assert.equal(new URL(String(destino)).pathname, ruta);
    assert.equal(opciones?.method, 'POST');
    assert.equal(new Headers(opciones?.headers).get('stripe-signature'), firma);
    assert.equal(await new Response(opciones?.body).text(), cuerpo);
    assert.equal(opciones?.redirect, 'manual');
    return new Response(null, { status: 204 });
  };
  const envio = t.mock.method(globalThis, 'fetch', simularFetch);
  const respuesta = await proxy.fetch(
    new Request('https://nucleo.ejemplo.invalid' + ruta, {
      method: 'POST',
      body: cuerpo,
      headers: { 'Content-Type': 'application/json', 'Stripe-Signature': firma },
    }),
    { ASSETS: { fetch: () => assert.fail('La petición va a la API.') } },
  );
  assert.equal(respuesta.status, 204);
  assert.equal(envio.mock.callCount(), 1);
});
