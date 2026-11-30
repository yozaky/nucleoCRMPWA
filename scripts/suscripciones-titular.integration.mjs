import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearId } from '../packages/shared/dist/index.js';
import { cliente, cuentaVerificada, empresaDelCorreo, origen, post } from './auth-fixture.mjs';
import { evento, factura, facturaInicial, procesarBandejaStripe } from './stripe-prueba.mjs';

const nativa = { 'X-Client': 'native' };

async function dueno() {
  const datos = await cuentaVerificada();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  const respuesta = await post('login', { correo: datos.correo, password: datos.password }, nativa);
  assert.equal(respuesta.status, 200);
  const { access_token: token, refresh_token: refresh } = await respuesta.json();
  return { cuenta, password: datos.password, token, refresh };
}

/** @param {string} empresa @param {string} sql @param {unknown[]} [parametros] */
async function consultar(empresa, sql, parametros = []) {
  await cliente.query('BEGIN');
  try {
    await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [empresa]);
    const resultado = await cliente.query(sql, parametros);
    await cliente.query('COMMIT');
    return resultado.rows;
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  }
}

/** @param {Awaited<ReturnType<typeof dueno>>} original @param {'dueno'|'vendedor'} [rol] */
async function unir(original, rol = 'dueno') {
  const persona = await dueno();
  const filas = await consultar(
    original.cuenta.id,
    `INSERT INTO membresia(empresa_id,usuario_id,rol_id)
     VALUES($1,$2,(SELECT id FROM rol WHERE empresa_id IS NULL AND clave=$3)) RETURNING id`,
    [original.cuenta.id, persona.cuenta.usuario_id, rol],
  );
  const id = filas[0].id;
  const respuesta = await post(
    'cambiar-empresa',
    {
      refresh_token: persona.refresh,
      membresia_id: id,
    },
    nativa,
  );
  assert.equal(respuesta.status, 200);
  return { ...persona, id, token: (await respuesta.json()).access_token };
}

/** @param {string} token @param {string} [ruta] @param {object} [entrada] @param {boolean} [esNativa] */
function api(token, ruta = '', entrada, esNativa = false) {
  return fetch(`${origen.replace(/\/auth$/, '')}/empresa/suscripcion/pago${ruta}`, {
    method: entrada ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(esNativa ? nativa : {}),
    },
    ...(entrada ? { body: JSON.stringify(entrada) } : {}),
  });
}

test('varios dueños requieren designación explícita y un tercero no puede aceptar', async () => {
  const original = await dueno();
  const receptor = await unir(original);
  const vendedor = await unir(original, 'vendedor');
  const ajeno = await dueno();
  for (const persona of [original, receptor])
    assert.deepEqual(await (await api(persona.token)).json(), { estado: 'no_disponible' });
  assert.equal((await api(vendedor.token, '/titular')).status, 403);
  assert.equal((await api(original.token, '/titular', undefined, true)).status, 403);
  assert.equal(
    (
      await api(receptor.token, '/titular/designar', {
        titular_id: receptor.id,
        password: receptor.password,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await api(original.token, '/titular/designar', {
        titular_id: ajeno.cuenta.membresia_id,
        password: original.password,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await api(original.token, '/titular/designar', {
        titular_id: receptor.id,
        password: 'Una frase sintética distinta',
      })
    ).status,
    403,
  );
  const previa = await (await api(original.token, '/titular')).json();
  assert.equal(previa.titular, null);
  assert.equal(previa.puede_designar, true);
  assert.deepEqual(
    previa.candidatos.map((/** @type {{id:string}} */ candidato) => candidato.id),
    [original.cuenta.membresia_id, receptor.id],
  );
  assert.equal(
    (
      await api(original.token, '/titular/designar', {
        titular_id: receptor.id,
        password: original.password,
      })
    ).status,
    204,
  );
  const { propuesta } = await (await api(receptor.token, '/titular')).json();
  assert.equal(propuesta.receptor.id, receptor.id);
  assert.equal(propuesta.puede_aceptar, true);
  assert.equal(
    (
      await api(ajeno.token, '/titular/aceptar', {
        propuesta_id: propuesta.id,
        password: ajeno.password,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await api(receptor.token, '/titular/aceptar', {
        propuesta_id: crearId(),
        password: receptor.password,
      })
    ).status,
    403,
  );
  assert.deepEqual(
    await consultar(ajeno.cuenta.id, 'SELECT empresa_id FROM titular_facturacion'),
    [],
  );
  assert.equal(
    (
      await api(receptor.token, '/titular/aceptar', {
        propuesta_id: propuesta.id,
        password: receptor.password,
      })
    ).status,
    204,
  );
  assert.equal(
    (
      await api(receptor.token, '/titular/aceptar', {
        propuesta_id: propuesta.id,
        password: receptor.password,
      })
    ).status,
    403,
  );
  assert.equal((await (await api(original.token)).json()).estado, 'no_disponible');
  assert.equal((await (await api(receptor.token)).json()).estado, 'disponible');
  const bitacora = await consultar(
    original.cuenta.id,
    "SELECT creado_por, cambios FROM bitacora_auditoria WHERE entidad_tipo='titular_facturacion' ORDER BY id",
  );
  assert.deepEqual(bitacora, [
    {
      creado_por: original.cuenta.membresia_id,
      cambios: { fase: 'propuesta', propuesta_id: propuesta.id, receptor: receptor.id },
    },
    {
      creado_por: receptor.id,
      cambios: { fase: 'designacion', anterior: null, titular: receptor.id },
    },
  ]);
});

test('transfiere un contrato conciliado y conserva su historia y la cobertura', async () => {
  const original = await dueno();
  assert.equal(
    (await api(original.token, '/autorizar', { password: original.password })).status,
    204,
  );
  assert.equal((await api(original.token, '/checkout', {})).status, 200);
  const receptor = await unir(original);
  assert.equal(
    (
      await api(original.token, '/titular/designar', {
        titular_id: receptor.id,
        password: original.password,
      })
    ).status,
    204,
  );
  const { propuesta } = await (await api(receptor.token, '/titular')).json();
  const aceptar = { propuesta_id: propuesta.id, password: receptor.password };
  assert.equal((await api(receptor.token, '/titular/aceptar', aceptar)).status, 409);
  assert.equal((await evento('invoice.payment_succeeded', factura(facturaInicial))).status, 204);
  await procesarBandejaStripe();
  assert.equal((await (await api(original.token)).json()).estado, 'activa');
  const contrato = () =>
    consultar(
      original.cuenta.id,
      "SELECT creado_por, periodo_actual_fin FROM suscripcion WHERE proveedor_pago='stripe'",
    );
  const antes = await contrato();
  assert.equal(antes[0].creado_por, original.cuenta.membresia_id);
  assert.equal((await api(receptor.token, '/titular/aceptar', aceptar)).status, 204);
  assert.deepEqual(await contrato(), antes);
  assert.equal(
    (await api(original.token, '/cancelar-renovacion', { password: original.password })).status,
    403,
  );
  assert.equal((await (await api(receptor.token)).json()).estado, 'activa');
  assert.equal(
    (await api(receptor.token, '/cancelar-renovacion', { password: receptor.password })).status,
    204,
  );
  assert.equal((await (await api(receptor.token)).json()).estado, 'termina');
});
