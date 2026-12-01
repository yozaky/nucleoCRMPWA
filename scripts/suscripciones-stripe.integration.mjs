import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  ConfigService,
  app,
  cliente,
  cuentaVerificada,
  empresaDelCorreo,
  ofertaSintetica,
  origen,
  post,
} from './auth-fixture.mjs';
import {
  metadata,
  clavesCheckout,
  configurarAltas,
  simularStripeReal,
  configurarOfertaStripe,
  configurarPortalStripe,
  tarjetaNuevaStripe,
  clienteId,
  enlacePortal,
  actualizacionesTarjeta,
  configurarRenovacionStripe,
  fijarFinStripe,
  configurarReversionStripe,
  actualizacionesPrograma,
  perderRespuestaProgramacion,
  cargoReversion,
  reembolsoReversion,
  disputaReversion,
  fin,
  enlace,
  facturaInicial,
  facturaRenovada,
  evento,
  factura,
  leerEventoStripe,
  adelantarReintentoStripe,
  bandejaStripePrueba,
  procesarBandejaStripe,
} from './stripe-prueba.mjs';

/** @param {...string} args */
async function operarStripe(...args) {
  const programa = fileURLToPath(new URL('./stripe-operar.mjs', import.meta.url));
  const { stdout } = await promisify(execFile)(process.execPath, [programa, ...args, '--test'], {
    timeout: 10_000,
  });
  return JSON.parse(stdout);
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
  const [intento] = await enEmpresa(cuenta.id, 'SELECT id, creado_en FROM intento_pago_stripe');
  assert.deepEqual(await operarStripe('intento', cuenta.id), {
    intento_id: intento.id,
    estado: 'pendiente',
    creado_en: intento.creado_en.toISOString(),
    checkout_registrado: false,
    requiere_revision: false,
  });
  assert.equal(await operarStripe('intento', ajeno.cuenta.id), null);
  configurarAltas(false);
  assert.deepEqual(await (await api(token, base)).json(), { estado: 'no_disponible' });
  assert.equal((await api(token, base + '/autorizar', { password: datos.password })).status, 409);
  assert.equal((await api(token, base + '/checkout', {})).status, 409);
  assert.deepEqual(clavesCheckout, []);
  configurarAltas(true);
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
  configurarAltas(false);
  assert.equal((await (await api(token, '')).json()).plan.clave, 'gratis');
  assert.equal(
    (await evento('invoice.payment_succeeded', factura(facturaInicial), { alterado: true })).status,
    400,
  );
  assert.equal(
    (await evento('invoice.payment_succeeded', factura(facturaInicial), { real: true })).status,
    400,
  );
  const idRenovacion = { id: 'evt_' + randomUUID().replaceAll('-', '') };
  assert.equal(
    (await evento('invoice.payment_succeeded', factura(facturaRenovada), idRenovacion)).status,
    204,
  );
  await procesarBandejaStripe();
  assert.deepEqual(await leerEventoStripe(idRenovacion.id), [
    {
      id: idRenovacion.id,
      tipo: 'invoice.payment_succeeded',
      referencia: facturaRenovada,
      procesado: false,
    },
  ]);
  assert.equal((await evento('invoice.payment_failed', factura(facturaInicial))).status, 204);
  assert.equal(
    (await evento('invoice.payment_succeeded', factura('in_monto_incorrecto'))).status,
    204,
  );
  await procesarBandejaStripe();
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
  const idInicial = { id: 'evt_' + randomUUID().replaceAll('-', '') };
  const entregas = await Promise.all([
    evento('invoice.payment_succeeded', factura(facturaInicial), idInicial),
    evento('invoice.payment_succeeded', factura(facturaInicial), idInicial),
  ]);
  for (const respuesta of entregas) assert.equal(respuesta.status, 204, await respuesta.text());
  assert.equal((await (await api(token, '')).json()).plan.clave, 'gratis');
  await Promise.all([procesarBandejaStripe(), procesarBandejaStripe()]);
  assert.equal((await (await api(token, '')).json()).plan.clave, 'inicio');
  assert.equal((await (await api(ajeno.token, '')).json()).plan.clave, 'gratis');
  assert.deepEqual(await (await api(token, base)).json(), { estado: 'activa' });
  assert.deepEqual(await leerEventoStripe(idInicial.id), [
    {
      id: idInicial.id,
      tipo: 'invoice.payment_succeeded',
      referencia: facturaInicial,
      procesado: true,
    },
  ]);
  assert.equal(
    (await evento('invoice.payment_succeeded', factura(facturaRenovada), idInicial)).status,
    400,
  );
  await adelantarReintentoStripe(idRenovacion.id);
  await procesarBandejaStripe();
  assert.equal((await leerEventoStripe(idRenovacion.id))[0].procesado, true);
  assert.equal((await evento('invoice.payment_succeeded', factura(facturaInicial))).status, 204);
  await procesarBandejaStripe();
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

test('la gracia y los avisos corresponden a un solo periodo y un pago tardío recupera Inicio', async () => {
  const { token, cuenta, datos } = await dueno();
  assert.equal((await api(token, '/pago/autorizar', { password: datos.password })).status, 204);
  assert.equal((await api(token, '/pago/checkout', {})).status, 200);
  assert.equal((await evento('invoice.payment_succeeded', factura(facturaInicial))).status, 204);
  await procesarBandejaStripe();
  const desde = Math.floor(Date.now() / 1000) - 3600;
  const corte = new Date(desde * 1000);
  await enEmpresa(
    cuenta.id,
    `UPDATE suscripcion
      SET inicio_en = CASE WHEN proveedor_pago = 'stripe'
        THEN $1::timestamptz - interval '1 day' ELSE $1::timestamptz - interval '2 days' END,
      periodo_actual_fin = CASE WHEN proveedor_pago = 'stripe' THEN $1::timestamptz END`,
    [corte],
  );
  configurarRenovacionStripe(desde, false);
  for (let entrega = 0; entrega < 2; entrega++)
    assert.equal((await evento('invoice.payment_failed', factura(facturaRenovada))).status, 204);
  await procesarBandejaStripe();
  const vigencia = await (await api(token, '')).json();
  assert.equal(vigencia.plan.clave, 'inicio');
  assert.equal(vigencia.estado_efectivo, 'en_gracia');
  assert.equal(vigencia.suscripcion.periodo_actual_fin, corte.toISOString());
  assert.equal(
    vigencia.suscripcion.gracia_hasta,
    new Date((desde + 7 * 86400) * 1000).toISOString(),
  );
  const avisos = () =>
    enEmpresa(
      cuenta.id,
      "SELECT titulo FROM notificacion WHERE tipo = 'sistema' ORDER BY creado_en",
    );
  assert.deepEqual(await avisos(), [{ titulo: 'Renovación pendiente' }]);
  await enEmpresa(
    cuenta.id,
    "UPDATE suscripcion SET gracia_hasta = periodo_actual_fin + interval '1 second' WHERE proveedor_pago = 'stripe'",
  );
  assert.equal((await (await api(token, '')).json()).plan.clave, 'gratis');
  configurarRenovacionStripe(desde, true);
  assert.equal((await evento('invoice.payment_succeeded', factura(facturaRenovada))).status, 204);
  await procesarBandejaStripe();
  const recuperada = await (await api(token, '')).json();
  assert.equal(recuperada.plan.clave, 'inicio');
  assert.equal(recuperada.estado_efectivo, 'activa');
  assert.equal(recuperada.suscripcion.gracia_hasta, null);
  assert.equal(
    recuperada.suscripcion.periodo_actual_fin,
    new Date((desde + 30 * 86400) * 1000).toISOString(),
  );
  assert.equal((await evento('invoice.payment_failed', factura(facturaRenovada))).status, 204);
  await procesarBandejaStripe();
  assert.deepEqual(await avisos(), [
    { titulo: 'Renovación pendiente' },
    { titulo: 'Renovación confirmada' },
  ]);
});

test('la bandeja solo se expone a la API mediante funciones acotadas', async () => {
  const privilegios = await cliente.query(`
    SELECT relrowsecurity AND relforcerowsecurity AS rls,
      has_table_privilege(current_user, oid, 'SELECT,INSERT,UPDATE,DELETE') AS acceso
    FROM pg_class
    WHERE oid = 'nucleo_jobs.evento_facturacion_stripe'::regclass
  `);
  assert.deepEqual(privilegios.rows, [{ rls: true, acceso: false }]);
  await assert.rejects(cliente.query('SELECT id FROM nucleo_jobs.evento_facturacion_stripe'), {
    code: '42501',
  });
  const externos = await cliente.query(`
    SELECT rolname
    FROM pg_roles
    WHERE rolname IN ('anon', 'authenticated')
      AND (has_table_privilege(rolname, 'nucleo_jobs.evento_facturacion_stripe', 'SELECT,INSERT,UPDATE,DELETE')
        OR has_function_privilege(rolname, 'nucleo_jobs.registrar_evento_stripe(text,text,text)', 'EXECUTE')
        OR has_function_privilege(rolname, 'nucleo_jobs.completar_evento_stripe(text)', 'EXECUTE')
        OR has_function_privilege(rolname, 'nucleo_jobs.reclamar_evento_stripe()', 'EXECUTE')
        OR has_function_privilege(rolname, 'nucleo_jobs.resolver_evento_stripe(text,uuid,boolean)', 'EXECUTE'))
  `);
  assert.deepEqual(externos.rows, []);
});

test('contrata una oferta anual vigente y vincula su versión a la factura', async () => {
  const { token, cuenta, datos } = await dueno();
  const base = '/pago';
  const seleccion = {
    plan: 'negocio',
    periodicidad: /** @type {const} */ ('anual'),
    base: 399000,
    impuesto: 63840,
  };
  const vigenteDesde = new Date(Date.now() - 60_000);
  const retirada = await ofertaSintetica({
    ...seleccion,
    version: 1,
    precio: 'price_OfertaNegocioSinteticaAnterior',
    desde: new Date(vigenteDesde.getTime() - 60_000),
    hasta: vigenteDesde,
  });
  const precio = 'price_OfertaNegocioSinteticaVigente';
  const ofertaId = await ofertaSintetica({
    ...seleccion,
    version: 2,
    precio,
    desde: vigenteDesde,
  });
  await ofertaSintetica({
    ...seleccion,
    version: 2,
    precio: 'price_OfertaNegocioSinteticaProduccion',
    entorno: 'produccion',
    desde: vigenteDesde,
  });
  assert.deepEqual(await (await api(token, base + '/ofertas', undefined, true)).json(), {
    datos: [],
  });
  const listado = await api(token, base + '/ofertas');
  assert.equal(listado.status, 200, await listado.clone().text());
  assert.deepEqual(
    (await listado.json()).datos.map((/** @type {{id:string}} */ oferta) => oferta.id),
    [ofertaId],
  );
  const confirmar = (oferta_id = ofertaId) =>
    api(token, base + '/autorizar', { oferta_id, password: datos.password });
  assert.equal((await confirmar(retirada)).status, 409);
  configurarOfertaStripe(precio, 462840, 'month');
  assert.equal((await confirmar()).status, 409);
  assert.deepEqual(await enEmpresa(cuenta.id, 'SELECT id FROM intento_pago_stripe'), []);

  configurarOfertaStripe(precio, 462840, 'year');
  assert.equal((await confirmar()).status, 204);
  assert.deepEqual(await (await api(token, base + '?catalogo=true')).json(), {
    estado: 'disponible',
    monto_centavos: 462840,
    oferta_id: ofertaId,
  });
  assert.deepEqual(await (await api(token, base)).json(), { estado: 'no_disponible' });
  assert.equal((await api(token, base + '/autorizar', { password: datos.password })).status, 409);
  assert.equal((await api(token, base + '/checkout', {})).status, 200);
  assert.equal((await evento('invoice.payment_succeeded', factura(facturaInicial))).status, 204);
  await procesarBandejaStripe();
  const vigente = await (await api(token, '')).json();
  assert.equal(vigente.plan.clave, 'negocio');
  assert.equal(vigente.suscripcion.periodicidad, 'anual');
  const periodos = await enEmpresa(
    cuenta.id,
    `
    SELECT i.oferta_id AS intento, s.oferta_id AS contrato, c.oferta_id AS cobro, c.monto
    FROM intento_pago_stripe i JOIN suscripcion s
      ON s.empresa_id=i.empresa_id AND s.referencia_externa=i.suscripcion_externa
    JOIN cobro_suscripcion c ON c.empresa_id=s.empresa_id AND c.suscripcion_id=s.id
  `,
  );
  assert.deepEqual(periodos, [
    { intento: ofertaId, contrato: ofertaId, cobro: ofertaId, monto: '4628.40' },
  ]);
});

test('otro worker recupera un reclamo abandonado y el anterior pierde su llave', async () => {
  const id = 'evt_' + randomUUID().replaceAll('-', '');
  const respuesta = await evento('checkout.session.expired', { id: 'cs_test_sintetico' }, { id });
  assert.equal(respuesta.status, 204);
  const bandeja = bandejaStripePrueba();
  const anterior = await bandeja.reclamar();
  assert.equal(anterior?.id, id);
  assert.equal(await bandeja.reclamar(), undefined);
  assert.deepEqual(await operarStripe('reintentar', id), { programado: false });
  assert.ok((await operarStripe('estado')).reclamados >= 1);
  await adelantarReintentoStripe(id);
  assert.deepEqual(await operarStripe('reintentar', id), { programado: true });
  const nuevo = await bandeja.reclamar();
  assert.equal(nuevo?.id, id);
  assert.ok(anterior && nuevo);
  assert.notEqual(nuevo.llave, anterior.llave);
  assert.equal(await bandeja.resolver(anterior, true), false);
  assert.equal((await leerEventoStripe(id))[0].procesado, false);
  assert.equal(await bandeja.resolver(nuevo, true), true);
  assert.equal((await leerEventoStripe(id))[0].procesado, true);
});

test('reserva y programa una sola renovación, recupera la respuesta perdida y permite cancelarla', async () => {
  const titular = await dueno();
  const ajeno = await dueno();
  const base = '/pago';
  const { token, cuenta, datos } = titular;
  const precio = 'price_TransicionSinteticaCreceAnual';
  const oferta_id = await ofertaSintetica({
    plan: 'crece',
    version: 1,
    precio,
    periodicidad: 'anual',
    base: 699000,
    impuesto: 111840,
    desde: new Date(Date.now() - 60_000),
  });
  assert.equal(
    (await api(token, base + '/preparar-cambio', { oferta_id, password: datos.password })).status,
    403,
  );
  assert.equal((await api(token, base + '/autorizar', { password: datos.password })).status, 204);
  assert.equal((await api(token, base + '/checkout', {})).status, 200);
  assert.equal((await evento('invoice.payment_succeeded', factura(facturaInicial))).status, 204);
  await procesarBandejaStripe();
  const contrato = () =>
    enEmpresa(
      cuenta.id,
      "SELECT id, plan_id, periodicidad, periodo_actual_fin FROM suscripcion WHERE proveedor_pago='stripe'",
    );
  const original = await contrato();
  assert.equal(original.length, 1);
  assert.deepEqual(await (await api(token, base + '/cambio-programado')).json(), { cambio: null });
  configurarOfertaStripe(precio, 810840, 'year');
  const preparar = (sesion = token, nativo = false) =>
    api(sesion, base + '/preparar-cambio', { oferta_id, password: datos.password }, nativo);
  assert.equal((await preparar(ajeno.token)).status, 403);
  assert.equal((await preparar(token, true)).status, 403);
  const respuestas = await Promise.all([preparar(), preparar()]);
  for (const respuesta of respuestas)
    assert.equal(respuesta.status, 200, await respuesta.clone().text());
  const [cambio, repetido] = await Promise.all(respuestas.map((respuesta) => respuesta.json()));
  assert.deepEqual(repetido, cambio);
  assert.equal(cambio.estado, 'preparada');
  assert.equal(cambio.oferta_id, oferta_id);
  assert.equal(cambio.periodicidad, 'anual');
  assert.equal(cambio.efectivo_en, original[0].periodo_actual_fin.toISOString());
  assert.deepEqual(await contrato(), original);
  assert.equal((await (await api(token, '')).json()).plan.clave, 'inicio');
  assert.deepEqual(await (await api(ajeno.token, base + '/cambio-programado')).json(), {
    cambio: null,
  });
  assert.deepEqual(await (await api(token, base + '/cambio-programado')).json(), { cambio });
  const auditoria = await enEmpresa(
    cuenta.id,
    "SELECT id FROM bitacora_auditoria WHERE entidad_tipo='cambio_plan_stripe'",
  );
  assert.equal(auditoria.length, 1);

  const otraSesion = await post('login', { correo: datos.correo, password: datos.password });
  assert.equal(otraSesion.status, 200);
  const { access_token: otroToken } = await otraSesion.json();
  const programar = (sesion = token, nativo = false) =>
    api(sesion, base + '/programar-cambio', { cambio_id: cambio.id }, nativo);
  assert.equal((await programar(otroToken)).status, 403);
  assert.equal((await programar(token, true)).status, 403);
  perderRespuestaProgramacion();
  assert.equal((await programar()).status, 500);
  assert.equal(actualizacionesPrograma, 1);
  const confirmaciones = await Promise.all([programar(), programar()]);
  for (const respuesta of confirmaciones) {
    assert.equal(respuesta.status, 200, await respuesta.clone().text());
    assert.deepEqual(await respuesta.json(), { ...cambio, estado: 'programada' });
  }
  assert.equal(actualizacionesPrograma, 1);
  assert.deepEqual(await contrato(), original);
  assert.equal(
    (await api(token, base + '/cancelar-renovacion', { password: datos.password })).status,
    204,
  );
  assert.equal(actualizacionesPrograma, 2);
  assert.deepEqual(await (await api(token, base + '/cambio-programado')).json(), { cambio: null });
  assert.deepEqual(await contrato(), original);
  assert.equal((await (await api(token, base)).json()).estado, 'termina');
});

test('acredita la factura del nuevo precio después de una falla y conserva los cobros históricos', async () => {
  const { token, cuenta, datos } = await dueno();
  const limite = Math.floor(Date.now() / 1000) + 180;
  fijarFinStripe(limite);
  assert.equal((await api(token, '/pago/autorizar', { password: datos.password })).status, 204);
  assert.equal((await api(token, '/pago/checkout', {})).status, 200);
  assert.equal((await evento('invoice.payment_succeeded', factura(facturaInicial))).status, 204);
  await procesarBandejaStripe();
  assert.equal((await (await api(token, '')).json()).plan.clave, 'inicio');

  const precio = 'price_OfertaNegocioSinteticaDeCambio';
  const oferta_id = await ofertaSintetica({
    plan: 'negocio',
    version: 1,
    precio,
    periodicidad: 'mensual',
    base: 39900,
    impuesto: 6384,
    desde: new Date(Date.now() - 60_000),
  });
  configurarOfertaStripe(precio, 46284, 'month');
  const autorizacion = await api(token, '/pago/preparar-cambio', {
    oferta_id,
    password: datos.password,
  });
  assert.equal(autorizacion.status, 200, await autorizacion.clone().text());
  const cambio = await autorizacion.json();
  perderRespuestaProgramacion();
  assert.equal((await api(token, '/pago/programar-cambio', { cambio_id: cambio.id })).status, 500);
  assert.equal(actualizacionesPrograma, 1);

  const consultar = () =>
    enEmpresa(
      cuenta.id,
      `
    SELECT s.oferta_id, s.periodo_actual_fin, s.gracia_hasta, c.estado AS estado_cambio
    FROM suscripcion s JOIN cambio_plan_stripe c ON c.empresa_id=s.empresa_id AND c.suscripcion_id=s.id
  `,
    );
  const opcion = { motivo: /** @type {const} */ ('subscription_update'), usarOferta: true };
  configurarRenovacionStripe(limite, false, { ...opcion, cambio: randomUUID() });
  assert.equal((await evento('invoice.payment_failed', factura(facturaRenovada))).status, 204);
  await procesarBandejaStripe();
  assert.deepEqual((await consultar())[0], {
    oferta_id: null,
    periodo_actual_fin: new Date(limite * 1000),
    gracia_hasta: null,
    estado_cambio: 'preparada',
  });

  configurarRenovacionStripe(limite, false, { ...opcion, cambio: cambio.id });
  assert.equal((await evento('invoice.payment_failed', factura(facturaRenovada))).status, 204);
  await procesarBandejaStripe();
  const [gracia] = await consultar();
  assert.equal(gracia.gracia_hasta.getTime(), (limite + 7 * 86400) * 1000);
  assert.equal(gracia.estado_cambio, 'preparada');
  assert.equal((await (await api(token, '')).json()).plan.clave, 'inicio');

  configurarRenovacionStripe(limite, true, { ...opcion, cambio: cambio.id });
  for (let duplicado = 0; duplicado < 2; duplicado++)
    assert.equal((await evento('invoice.payment_succeeded', factura(facturaRenovada))).status, 204);
  await procesarBandejaStripe();
  const confirmado = await consultar();
  assert.deepEqual(confirmado, [
    {
      oferta_id,
      periodo_actual_fin: new Date((limite + 30 * 86400) * 1000),
      gracia_hasta: null,
      estado_cambio: 'aplicada',
    },
  ]);
  assert.equal((await (await api(token, '')).json()).plan.clave, 'negocio');

  const facturaAtrasada = 'in_ciclo_historico';
  configurarRenovacionStripe(limite - 30 * 86400, true, { facturaId: facturaAtrasada });
  assert.equal((await evento('invoice.payment_succeeded', factura(facturaAtrasada))).status, 204);
  await procesarBandejaStripe();
  assert.deepEqual(await consultar(), confirmado);
  assert.deepEqual(
    await enEmpresa(
      cuenta.id,
      `
    SELECT oferta_id, monto FROM cobro_suscripcion WHERE proveedor='stripe' ORDER BY referencia_externa
  `,
    ),
    [
      { oferta_id: null, monto: '230.84' },
      { oferta_id: null, monto: '230.84' },
      { oferta_id, monto: '462.84' },
    ],
  );
});

test('el portal verifica al titular y solo una actualización firmada sustituye la tarjeta', async () => {
  const { token, cuenta, datos } = await dueno();
  const otro = await dueno();
  const destino = '/pago/portal';
  const abrir = (sesion = token, nativo = false) =>
    api(sesion, destino, { password: datos.password }, nativo);
  assert.equal((await abrir()).status, 404);
  configurarPortalStripe(true);
  assert.equal(
    (await (await api(token, '/pago?catalogo=true')).json()).puede_actualizar_tarjeta,
    undefined,
  );
  assert.equal((await api(token, '/pago/autorizar', { password: datos.password })).status, 204);
  assert.equal((await api(token, '/pago/checkout', {})).status, 200);
  assert.equal((await evento('invoice.payment_succeeded', factura(facturaInicial))).status, 204);
  await procesarBandejaStripe();
  const contrato = () =>
    enEmpresa(
      cuenta.id,
      "SELECT plan_id, periodo_actual_fin, gracia_hasta FROM suscripcion WHERE proveedor_pago='stripe'",
    );
  const antes = await contrato();
  assert.equal(antes.length, 1);
  const estado = await (await api(token, '/pago?catalogo=true')).json();
  assert.equal(estado.puede_actualizar_tarjeta, true);
  assert.equal((await abrir(otro.token)).status, 403);
  assert.equal((await abrir(token, true)).status, 403);
  configurarPortalStripe(true, false);
  const respuestaInsegura = await abrir();
  assert.equal(respuestaInsegura.status, 409, await respuestaInsegura.clone().text());
  configurarPortalStripe(true);
  const portal = await abrir();
  assert.equal(portal.status, 200, await portal.clone().text());
  assert.match(portal.headers.get('cache-control') ?? '', /no-store/);
  assert.deepEqual(await portal.json(), { url: enlacePortal });

  tarjetaNuevaStripe('pm_NuevaTarjetaSintetica');
  const cliente = { id: clienteId };
  assert.equal((await evento('customer.updated', cliente)).status, 204);
  await procesarBandejaStripe();
  assert.equal(actualizacionesTarjeta, 0);
  const anterior = { invoice_settings: { default_payment_method: null } };
  assert.equal(
    (await evento('customer.updated', cliente, { anterior, alterado: true })).status,
    400,
  );
  assert.equal((await evento('customer.updated', cliente, { anterior })).status, 204);
  assert.equal((await evento('customer.updated', cliente, { anterior })).status, 204);
  await procesarBandejaStripe();
  assert.equal(actualizacionesTarjeta, 1);
  assert.deepEqual(await contrato(), antes);
  assert.equal(
    (
      await enEmpresa(
        cuenta.id,
        "SELECT id FROM bitacora_auditoria WHERE cambios->>'motivo'='tarjeta_actualizada'",
      )
    ).length,
    1,
  );
});

test('el reembolso total y el contracargo perdido abren revisiones sin cambiar la cobertura', async () => {
  const { token, cuenta, datos } = await dueno();
  const otra = await dueno();
  assert.equal((await api(token, '/pago/autorizar', { password: datos.password })).status, 204);
  assert.equal((await api(token, '/pago/checkout', {})).status, 200);
  const reversiones = () =>
    enEmpresa(
      cuenta.id,
      'SELECT tipo, monto_centavos, cobro_id FROM reversion_cobro_stripe ORDER BY tipo',
    );

  const cargo = { id: cargoReversion };
  configurarReversionStripe({ confirmado: 1000, solicitado: 23084 });
  assert.equal((await evento('charge.refunded', cargo)).status, 204);
  await procesarBandejaStripe();
  assert.deepEqual(await reversiones(), []);

  configurarReversionStripe({ confirmado: 23084 });
  const pendiente = 'evt_' + randomUUID().replaceAll('-', '');
  assert.equal((await evento('charge.refunded', cargo, { id: pendiente })).status, 204);
  await procesarBandejaStripe();
  assert.equal((await leerEventoStripe(pendiente))[0].procesado, false);
  assert.deepEqual(await reversiones(), []);
  assert.equal((await evento('invoice.payment_succeeded', factura(facturaInicial))).status, 204);
  await procesarBandejaStripe();
  const contrato = () =>
    enEmpresa(
      cuenta.id,
      "SELECT id, estado, periodo_actual_fin, gracia_hasta FROM suscripcion WHERE proveedor_pago='stripe'",
    );
  const cobertura = await contrato();
  const [cobro] = await enEmpresa(
    cuenta.id,
    "SELECT id, estado, periodo_fin FROM cobro_suscripcion WHERE proveedor='stripe'",
  );
  assert.equal(cobro.estado, 'pagado');
  await adelantarReintentoStripe(pendiente);
  await procesarBandejaStripe();
  assert.equal((await leerEventoStripe(pendiente))[0].procesado, true);
  assert.equal((await evento('refund.updated', { id: reembolsoReversion })).status, 204);
  assert.equal((await evento('charge.refunded', cargo)).status, 204);
  await Promise.all([procesarBandejaStripe(), procesarBandejaStripe()]);
  assert.deepEqual(await reversiones(), [
    { tipo: 'reembolso_total', monto_centavos: 23084, cobro_id: cobro.id },
  ]);

  const disputa = { id: disputaReversion };
  assert.equal((await evento('charge.dispute.closed', disputa)).status, 204);
  await procesarBandejaStripe();
  assert.equal((await reversiones()).length, 1);
  configurarReversionStripe({ confirmado: 23084, disputa: 'lost' });
  assert.equal((await evento('charge.dispute.closed', disputa)).status, 204);
  assert.equal((await evento('charge.dispute.closed', disputa)).status, 204);
  await Promise.all([procesarBandejaStripe(), procesarBandejaStripe()]);
  assert.deepEqual(await reversiones(), [
    { tipo: 'contracargo_perdido', monto_centavos: 19000, cobro_id: cobro.id },
    { tipo: 'reembolso_total', monto_centavos: 23084, cobro_id: cobro.id },
  ]);
  assert.deepEqual(await contrato(), cobertura);
  assert.deepEqual(
    await enEmpresa(
      cuenta.id,
      "SELECT id, estado, periodo_fin FROM cobro_suscripcion WHERE proveedor='stripe'",
    ),
    [cobro],
  );
  assert.equal((await (await api(token, '')).json()).plan.clave, 'inicio');
  assert.deepEqual(await enEmpresa(otra.cuenta.id, 'SELECT id FROM reversion_cobro_stripe'), []);
  const avisos = await enEmpresa(
    cuenta.id,
    "SELECT titulo FROM notificacion WHERE titulo IN ('Contracargo en revisión','Reembolso en revisión') ORDER BY titulo",
  );
  assert.deepEqual(avisos, [
    { titulo: 'Contracargo en revisión' },
    { titulo: 'Reembolso en revisión' },
  ]);
  const bitacora = await enEmpresa(
    cuenta.id,
    "SELECT id FROM bitacora_auditoria WHERE entidad_tipo='reversion_cobro_stripe'",
  );
  assert.equal(bitacora.length, 2);

  const admin = `${origen.replace(/\/auth$/, '')}/admin`;
  const lista = (sesion = otra.token, empresa = cuenta.id, consulta = '') =>
    fetch(`${admin}/reversiones-facturacion?empresa_id=${empresa}${consulta}`, {
      headers: { Authorization: `Bearer ${sesion}` },
    });
  assert.equal((await lista(token)).status, 403);
  app.get(ConfigService).set('OPERADORES_PLANES_IDS', [otra.cuenta.usuario_id]);
  assert.deepEqual(await (await lista(otra.token, otra.cuenta.id)).json(), {
    datos: [],
    siguiente_cursor: null,
  });
  const primera = await lista(otra.token, cuenta.id, '&limite=1');
  assert.equal(primera.status, 200, await primera.clone().text());
  const primeraPagina = await primera.json();
  assert.equal(primeraPagina.datos.length, 1);
  const segundaPagina = await (
    await lista(otra.token, cuenta.id, `&limite=1&cursor=${primeraPagina.siguiente_cursor}`)
  ).json();
  assert.equal(segundaPagina.datos.length, 1);
  assert.equal(segundaPagina.siguiente_cursor, null);
  assert.notEqual(segundaPagina.datos[0].id, primeraPagina.datos[0].id);
  const caso = primeraPagina.datos[0];
  const motivo = 'Se revisó la reversión y se conservó el periodo cubierto.';
  const resolver = (empresa = cuenta.id) =>
    fetch(`${admin}/resolver-reversion-facturacion`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${otra.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ empresa_id: empresa, reversion_id: caso.id, motivo }),
    });
  assert.equal((await resolver(otra.cuenta.id)).status, 404);
  const resultados = await Promise.all([resolver(), resolver()]);
  assert.deepEqual(resultados.map((resultado) => resultado.status).sort(), [204, 409]);
  assert.deepEqual(await contrato(), cobertura);
  const pendientes = await (await lista()).json();
  assert.equal(pendientes.datos.length, 1);
  assert.equal(pendientes.datos[0].id, segundaPagina.datos[0].id);
  const revisadas = await (await lista(otra.token, cuenta.id, '&estado=revisada')).json();
  assert.equal(revisadas.datos.length, 1);
  assert.equal(revisadas.datos[0].id, caso.id);
  assert.equal(revisadas.datos[0].motivo_revision, motivo);
  assert.ok(revisadas.datos[0].revisado_en);
  const [revision] = await enEmpresa(
    cuenta.id,
    "SELECT cambios FROM bitacora_auditoria WHERE entidad_tipo='reversion_cobro_stripe' AND accion='actualizar'",
  );
  assert.deepEqual(revision.cambios, {
    resolucion: 'conservar_cobertura',
    cobro_id: cobro.id,
    motivo,
    operador_usuario_id: otra.cuenta.usuario_id,
  });
  await assert.rejects(enEmpresa(cuenta.id, 'UPDATE reversion_cobro_stripe SET monto_centavos=1'), {
    code: '42501',
  });
});

test('procesa una compra real simulada solo desde el catálogo y la bandeja de su modo', async () => {
  const idPrueba = 'evt_' + randomUUID().replaceAll('-', '');
  assert.equal(
    (await evento('invoice.payment_succeeded', { id: 'in_OtroModo' }, { id: idPrueba })).status,
    204,
  );
  simularStripeReal();
  const { token, cuenta, datos } = await dueno();
  const desde = new Date(Date.now() - 60_000);
  const condiciones = {
    plan: 'inicio',
    version: 1,
    periodicidad: /** @type {const} */ ('mensual'),
    base: 14900,
    impuesto: 2384,
    desde,
  };
  const prueba = await ofertaSintetica({ ...condiciones, precio: 'price_ModoPrueba' });
  const oferta = await ofertaSintetica({
    ...condiciones,
    precio: 'price_ModoReal',
    entorno: 'produccion',
  });
  configurarOfertaStripe('price_ModoReal', 17284, 'month');
  assert.deepEqual(await (await api(token, '/pago?catalogo=true')).json(), {
    estado: 'no_disponible',
  });
  configurarAltas(true);
  assert.deepEqual(await (await api(token, '/pago')).json(), { estado: 'no_disponible' });
  const catalogo = await (await api(token, '/pago/ofertas')).json();
  const ids = catalogo.datos.map((/** @type {{id: string}} */ fila) => fila.id);
  assert.ok(ids.includes(oferta));
  assert.ok(!ids.includes(prueba));
  assert.equal(
    (await api(token, '/pago/autorizar', { password: datos.password, oferta_id: prueba })).status,
    409,
  );
  assert.equal(
    (await api(token, '/pago/autorizar', { password: datos.password, oferta_id: oferta })).status,
    204,
  );
  const checkout = await api(token, '/pago/checkout', {});
  assert.equal(checkout.status, 200);
  assert.match(JSON.stringify(await checkout.json()), /cs_live_/);
  assert.equal((await evento('invoice.payment_succeeded', factura(facturaInicial))).status, 400);
  const idExpirado = 'evt_' + randomUUID().replaceAll('-', '');
  assert.equal(
    (
      await evento(
        'checkout.session.expired',
        { id: 'cs_live_expirado' },
        { real: true, id: idExpirado },
      )
    ).status,
    204,
  );
  assert.equal(
    (await evento('invoice.payment_succeeded', factura(facturaInicial), { real: true })).status,
    204,
  );
  await procesarBandejaStripe();
  const [contrato] = await enEmpresa(
    cuenta.id,
    'SELECT oferta_id FROM suscripcion WHERE proveedor_pago = $1',
    ['stripe'],
  );
  assert.equal(contrato?.oferta_id, oferta);
  assert.equal((await leerEventoStripe(idPrueba))[0]?.procesado, false);
  assert.equal((await leerEventoStripe(idExpirado))[0]?.procesado, true);
});
