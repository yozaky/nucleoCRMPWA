import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearId } from '../packages/shared/dist/index.js';
import {
  app,
  cliente,
  ConfigService,
  correos,
  cuentaVerificada,
  empresaDelCorreo,
  origen,
  post,
} from './auth-fixture.mjs';
import {
  configurarConciliacionStripe,
  evento,
  factura,
  facturaInicial,
  procesarBandejaStripe,
} from './stripe-prueba.mjs';

const nativa = { 'X-Client': 'native' };

async function dueno() {
  const datos = await cuentaVerificada();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  const respuesta = await post('login', { correo: datos.correo, password: datos.password }, nativa);
  assert.equal(respuesta.status, 200);
  const { access_token: token, refresh_token: refresh } = await respuesta.json();
  return { cuenta, correo: datos.correo, password: datos.password, token, refresh };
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

test('conserva la cobertura y el asiento de Gratis para el nuevo titular', async () => {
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
  await consultar(
    original.cuenta.id,
    "UPDATE suscripcion SET periodo_actual_fin=inicio_en WHERE proveedor_pago='stripe'",
  );
  assert.deepEqual(
    await consultar(
      original.cuenta.id,
      'SELECT membresia_id FROM public.excedentes_cupo_gratis($1, now())',
      [original.cuenta.id],
    ),
    [{ membresia_id: original.cuenta.membresia_id }],
  );
  assert.equal((await api(receptor.token, '/titular')).status, 200);
  assert.equal((await api(original.token, '/titular')).status, 401);
  const miembros = await consultar(
    original.cuenta.id,
    'SELECT id, estado FROM membresia ORDER BY creado_en, id',
  );
  assert.deepEqual(miembros, [
    { id: original.cuenta.membresia_id, estado: 'suspendida' },
    { id: receptor.id, estado: 'activa' },
  ]);
});

/** @param {Awaited<ReturnType<typeof dueno>>} persona */
async function vincularGoogle(persona) {
  await cliente.query('UPDATE usuario SET google_id=$2, password_hash=NULL WHERE id=$1', [
    persona.cuenta.usuario_id,
    'google-sintetico-' + crearId(),
  ]);
}

/** @param {Awaited<ReturnType<typeof dueno>>} persona @param {object} accion */
async function retoPorCorreo(persona, accion) {
  const respuesta = await api(persona.token, '/confirmacion-correo', accion);
  assert.equal(respuesta.status, 200, await respuesta.clone().text());
  const correo = correos.at(-1);
  assert.equal(correo?.destinatario, persona.correo);
  const codigo = correo?.texto.match(/^Código: (\d{10})$/m)?.[1];
  assert.ok(codigo);
  const reto = await respuesta.json();
  assert.deepEqual(Object.keys(reto), ['reto_id']);
  return { reto_id: reto.reto_id, codigo };
}

test('el código de una cuenta de Google queda ligado a la sesión, la acción y un solo uso', async () => {
  const persona = await dueno();
  const otraSesion = await post(
    'login',
    { correo: persona.correo, password: persona.password },
    nativa,
  );
  assert.equal(otraSesion.status, 200);
  const otroToken = (await otraSesion.json()).access_token;
  await vincularGoogle(persona);
  assert.deepEqual(await (await api(persona.token)).json(), { estado: 'no_disponible' });
  assert.deepEqual(await (await api(persona.token, '?confirmacion=correo')).json(), {
    estado: 'disponible',
    monto_centavos: 23084,
    confirmacion: 'correo',
  });
  assert.equal(
    (await api(persona.token, '/confirmacion-correo', { accion: 'autorizar' }, true)).status,
    403,
  );
  const reto = await retoPorCorreo(persona, { accion: 'autorizar' });
  assert.equal((await api(otroToken, '/autorizar', reto)).status, 403);
  assert.equal(
    (
      await api(persona.token, '/titular/designar', {
        titular_id: persona.cuenta.membresia_id,
        ...reto,
      })
    ).status,
    403,
  );
  const respuestas = await Promise.all([
    api(persona.token, '/autorizar', reto),
    api(persona.token, '/autorizar', reto),
  ]);
  assert.deepEqual(respuestas.map((respuesta) => respuesta.status).sort(), [204, 403]);
  assert.equal((await api(persona.token, '/checkout', {})).status, 200);
});

test('la confirmación de un receptor con Google vence y se puede solicitar otra', async () => {
  const original = await dueno();
  const receptor = await unir(original);
  await vincularGoogle(receptor);
  assert.equal(
    (
      await api(original.token, '/titular/designar', {
        titular_id: receptor.id,
        password: original.password,
      })
    ).status,
    204,
  );
  const { propuesta, confirmacion } = await (await api(receptor.token, '/titular')).json();
  assert.equal(confirmacion, 'correo');
  const aviso = { accion: 'aceptar', propuesta_id: propuesta.id };
  const caducado = await retoPorCorreo(receptor, aviso);
  await cliente.query(
    "UPDATE auth_token SET creado_en=now() - interval '2 minutes', expira_en=now() - interval '1 minute' WHERE id=$1",
    [caducado.reto_id],
  );
  assert.equal(
    (
      await api(receptor.token, '/titular/aceptar', {
        ...caducado,
        propuesta_id: propuesta.id,
      })
    ).status,
    403,
  );
  const vigente = await retoPorCorreo(receptor, aviso);
  assert.equal(
    (
      await api(receptor.token, '/titular/aceptar', {
        ...vigente,
        propuesta_id: propuesta.id,
      })
    ).status,
    204,
  );
  assert.equal(
    (await (await api(receptor.token, '?confirmacion=correo')).json()).estado,
    'disponible',
  );
});

test('el operador recupera un titular inactivo después de conciliar el pago', async () => {
  const original = await dueno();
  const receptor = await unir(original);
  const operador = await dueno();
  const empresa = original.cuenta.id;
  const motivo = 'Soporte verificó la titularidad del negocio sintético';
  const ruta = `${origen.replace(/\/auth$/, '')}/admin/recuperar-titular-facturacion`;
  /** @param {string} token @param {string} [titular] */
  const recuperar = (token, titular = receptor.id) =>
    fetch(ruta, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ empresa_id: empresa, titular_id: titular, motivo }),
    });

  assert.equal((await recuperar(receptor.token)).status, 403);
  app.get(ConfigService).set('OPERADORES_PLANES_IDS', [operador.cuenta.usuario_id]);
  assert.equal(
    (
      await api(original.token, '/titular/designar', {
        titular_id: original.cuenta.membresia_id,
        password: original.password,
      })
    ).status,
    204,
  );
  assert.equal((await recuperar(operador.token)).status, 409);
  assert.equal(
    (await api(original.token, '/autorizar', { password: original.password })).status,
    204,
  );
  assert.equal((await api(original.token, '/checkout', {})).status, 200);
  await consultar(empresa, "UPDATE membresia SET estado='suspendida' WHERE id=$1", [
    original.cuenta.membresia_id,
  ]);
  assert.equal((await recuperar(operador.token, operador.cuenta.membresia_id)).status, 404);
  assert.equal((await recuperar(operador.token)).status, 409);
  assert.equal((await evento('invoice.payment_succeeded', factura(facturaInicial))).status, 204);
  await procesarBandejaStripe();
  const contrato = () =>
    consultar(
      empresa,
      "SELECT creado_por, periodo_actual_fin, referencia_externa FROM suscripcion WHERE proveedor_pago='stripe'",
    );
  const antes = await contrato();
  assert.equal(antes.length, 1);
  const respuesta = await recuperar(operador.token);
  assert.equal(respuesta.status, 204, await respuesta.text());
  assert.equal((await recuperar(operador.token)).status, 409);
  assert.deepEqual(await contrato(), antes);
  assert.deepEqual(await (await api(receptor.token)).json(), { estado: 'activa' });
  assert.deepEqual(
    await consultar(
      empresa,
      "SELECT usuario_id, creado_por, cambios FROM bitacora_auditoria WHERE entidad_tipo='titular_facturacion' AND cambios->>'fase'='recuperacion'",
    ),
    [
      {
        usuario_id: null,
        creado_por: null,
        cambios: {
          fase: 'recuperacion',
          anterior: original.cuenta.membresia_id,
          titular: receptor.id,
          motivo,
          operador_usuario_id: operador.cuenta.usuario_id,
        },
      },
    ],
  );
});

test('el operador solo cierra Checkouts abandonados con evidencia de Stripe', async () => {
  const comprador = await dueno();
  const operador = await dueno();
  const empresa = comprador.cuenta.id;
  const motivo = 'Conciliación de solicitud de pago sintética';
  app.get(ConfigService).set('OPERADORES_PLANES_IDS', [operador.cuenta.usuario_id]);
  /** @param {string} intento @param {string} [token] @param {string} [empresaId] */
  const conciliar = (intento, token = operador.token, empresaId = empresa) =>
    fetch(`${origen.replace(/\/auth$/, '')}/admin/conciliar-checkout-sin-cobro`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ empresa_id: empresaId, intento_id: intento, motivo }),
    });
  const autorizar = () => api(comprador.token, '/autorizar', { password: comprador.password });
  const vigente = () =>
    consultar(empresa, "SELECT id FROM intento_pago_stripe WHERE estado = 'pendiente'");

  assert.equal((await autorizar()).status, 204);
  const [{ id: primero }] = await vigente();
  assert.equal((await conciliar(primero, comprador.token)).status, 403);
  assert.equal((await conciliar(primero, operador.token, operador.cuenta.id)).status, 404);
  assert.equal((await conciliar(primero)).status, 409);
  await consultar(
    empresa,
    "UPDATE intento_pago_stripe SET creado_en=now()-interval '3 hours' WHERE id=$1",
    [primero],
  );
  configurarConciliacionStripe('ausente', true);
  assert.equal((await conciliar(primero)).status, 409);
  configurarConciliacionStripe('ausente');
  const ausencia = await conciliar(primero);
  assert.equal(ausencia.status, 204, await ausencia.text());
  assert.equal((await api(comprador.token, '/checkout', {})).status, 403);

  assert.equal((await autorizar()).status, 204);
  const [{ id: segundo }] = await vigente();
  assert.notEqual(segundo, primero);
  assert.equal((await api(comprador.token, '/checkout', {})).status, 200);
  assert.equal((await conciliar(segundo)).status, 409);
  configurarConciliacionStripe('complete');
  assert.equal((await conciliar(segundo)).status, 409);
  configurarConciliacionStripe('expired');
  const expirado = await conciliar(segundo);
  assert.equal(expirado.status, 204, await expirado.text());
  assert.deepEqual(await vigente(), []);
  assert.deepEqual(
    await consultar(
      empresa,
      "SELECT entidad_id, cambios->>'evidencia' AS evidencia FROM bitacora_auditoria WHERE cambios->>'fase'='cierre_sin_cobro' ORDER BY id",
    ),
    [
      { entidad_id: primero, evidencia: 'sin_sesion' },
      { entidad_id: segundo, evidencia: 'sesion_expirada' },
    ],
  );
  assert.equal((await (await api(comprador.token)).json()).estado, 'disponible');
});
