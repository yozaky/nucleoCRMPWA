import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cliente, cuentaVerificada, empresaDelCorreo, origen, post } from './auth-fixture.mjs';

async function iniciarSesion() {
  const datos = await cuentaVerificada();
  const respuesta = await post(
    'login',
    { correo: datos.correo, password: datos.password },
    { 'X-Client': 'native' },
  );
  assert.equal(respuesta.status, 200);
  /** @type {{ access_token: string }} */
  const tokens = await respuesta.json();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  return { cuenta, tokens, correo: datos.correo };
}

/**
 * @param {string} empresaId
 * @param {string} consulta
 * @param {unknown[]} [params]
 * @returns {Promise<import('pg').QueryResult<Record<string, any>>>}
 */
async function enEmpresa(empresaId, consulta, params = []) {
  await cliente.query('BEGIN');
  try {
    await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [empresaId]);
    const res = await cliente.query(consulta, params);
    await cliente.query('COMMIT');
    return res;
  } catch (err) {
    await cliente.query('ROLLBACK');
    throw err;
  }
}

test('POST /exportaciones rechaza peticiones sin autenticación con 401', async () => {
  const urlBase = origen.replace(/\/auth$/, '');
  const res = await fetch(`${urlBase}/exportaciones`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tipo: 'clientes' }),
  });
  assert.equal(res.status, 401);
  /** @type {Record<string, any>} */
  const problema = await res.json();
  assert.equal(problema['code'], 'NO_AUTENTICADO');
});

test('POST /exportaciones crea exportación de clientes y permite su descarga', async () => {
  const { cuenta, tokens } = await iniciarSesion();
  const urlBase = origen.replace(/\/auth$/, '');

  // Insertar un cliente de prueba en la empresa
  await enEmpresa(
    cuenta.id,
    `INSERT INTO cliente(empresa_id, tipo, nombre)
     VALUES($1, 'persona', 'Cliente Exportacion Uno')`,
    [cuenta.id],
  );

  const resCrear = await fetch(`${urlBase}/exportaciones`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokens.access_token}`,
    },
    body: JSON.stringify({ tipo: 'clientes' }),
  });

  assert.equal(resCrear.status, 201);
  /** @type {Record<string, any>} */
  const exportacion = await resCrear.json();
  assert.ok(exportacion['id']);
  assert.equal(exportacion['tipo'], 'clientes');
  assert.equal(exportacion['estado'], 'lista');
  assert.ok(exportacion['archivo_id']);

  // Consultar por ID
  const resConsultar = await fetch(`${urlBase}/exportaciones/${exportacion['id']}`, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  assert.equal(resConsultar.status, 200);
  /** @type {Record<string, any>} */
  const consultada = await resConsultar.json();
  assert.equal(consultada['id'], exportacion['id']);
  assert.equal(consultada['estado'], 'lista');

  // Descargar archivo
  const resDescarga = await fetch(`${urlBase}/exportaciones/${exportacion['id']}/descarga`, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  assert.equal(resDescarga.status, 200);
  assert.equal(resDescarga.headers.get('content-type'), 'application/json');

  /** @type {Record<string, any>} */
  const paquete = await resDescarga.json();
  assert.equal(paquete['formato'], 'nucleo_exportacion_v1');
  assert.equal(paquete['tipo'], 'clientes');
  assert.equal(paquete['empresa_id'], cuenta.id);
  assert.ok(Array.isArray(paquete['datos']?.['clientes']));
  const nombres = paquete['datos']['clientes'].map((c) => c.nombre);
  assert.ok(nombres.includes('Cliente Exportacion Uno'));
});

test('POST /exportaciones con tipo empresa_completa exporta datos del negocio', async () => {
  const { cuenta, tokens } = await iniciarSesion();
  const urlBase = origen.replace(/\/auth$/, '');

  const res = await fetch(`${urlBase}/exportaciones`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokens.access_token}`,
    },
    body: JSON.stringify({ tipo: 'empresa_completa' }),
  });

  assert.equal(res.status, 201);
  /** @type {Record<string, any>} */
  const exp = await res.json();
  assert.equal(exp['tipo'], 'empresa_completa');
  assert.equal(exp['estado'], 'lista');

  const resDescarga = await fetch(`${urlBase}/exportaciones/${exp['id']}/descarga`, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  assert.equal(resDescarga.status, 200);
  /** @type {Record<string, any>} */
  const paquete = await resDescarga.json();
  assert.equal(paquete['tipo'], 'empresa_completa');
  assert.ok(paquete['datos']?.['empresa']);
  assert.equal(paquete['datos']['empresa']['id'], cuenta.id);
});

test('POST /exportaciones con tipo datos_de_cliente exporta datos del cliente específico', async () => {
  const { cuenta, tokens } = await iniciarSesion();
  const urlBase = origen.replace(/\/auth$/, '');

  const ins = await enEmpresa(
    cuenta.id,
    `INSERT INTO cliente(empresa_id, tipo, nombre)
     VALUES($1, 'persona', 'Cliente Individual') RETURNING id::text`,
    [cuenta.id],
  );
  const clienteId = ins.rows[0]?.id;
  assert.ok(clienteId);

  const res = await fetch(`${urlBase}/exportaciones`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokens.access_token}`,
    },
    body: JSON.stringify({ tipo: 'datos_de_cliente', cliente_id: clienteId }),
  });

  assert.equal(res.status, 201);
  /** @type {Record<string, any>} */
  const exp = await res.json();
  assert.equal(exp['tipo'], 'datos_de_cliente');

  const resDescarga = await fetch(`${urlBase}/exportaciones/${exp['id']}/descarga`, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  assert.equal(resDescarga.status, 200);
  /** @type {Record<string, any>} */
  const paquete = await resDescarga.json();
  assert.equal(paquete['datos']?.['cliente']?.['nombre'], 'Cliente Individual');
});

test('Aislamiento: Empresa B no puede consultar ni descargar exportación de Empresa A', async () => {
  const sesionA = await iniciarSesion();
  const sesionB = await iniciarSesion();
  const urlBase = origen.replace(/\/auth$/, '');

  // Crear exportación con Empresa A
  const resA = await fetch(`${urlBase}/exportaciones`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sesionA.tokens.access_token}`,
    },
    body: JSON.stringify({ tipo: 'clientes' }),
  });
  assert.equal(resA.status, 201);
  /** @type {Record<string, any>} */
  const expA = await resA.json();

  // Empresa B intenta consultar
  const resConsultarB = await fetch(`${urlBase}/exportaciones/${expA['id']}`, {
    headers: { Authorization: `Bearer ${sesionB.tokens.access_token}` },
  });
  assert.equal(resConsultarB.status, 404);

  // Empresa B intenta descargar
  const resDescargaB = await fetch(`${urlBase}/exportaciones/${expA['id']}/descarga`, {
    headers: { Authorization: `Bearer ${sesionB.tokens.access_token}` },
  });
  assert.equal(resDescargaB.status, 404);
});

test('Exportación en suscripción cancelada: permite crear y descargar exportación', async () => {
  const { cuenta, tokens } = await iniciarSesion();
  const urlBase = origen.replace(/\/auth$/, '');

  // Cambiar suscripción a cancelada para verificar modo exportacion
  await enEmpresa(cuenta.id, `UPDATE suscripcion SET estado = 'cancelada' WHERE empresa_id = $1`, [
    cuenta.id,
  ]);

  const res = await fetch(`${urlBase}/exportaciones`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokens.access_token}`,
    },
    body: JSON.stringify({ tipo: 'empresa_completa' }),
  });

  assert.equal(res.status, 201);
  /** @type {Record<string, any>} */
  const exp = await res.json();

  const resDescarga = await fetch(`${urlBase}/exportaciones/${exp['id']}/descarga`, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  assert.equal(resDescarga.status, 200);
});
