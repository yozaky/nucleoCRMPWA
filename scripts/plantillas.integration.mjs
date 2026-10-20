import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cliente } from './auth-fixture.mjs';
import { iniciar, pedir, padre, enEmpresa, error } from './crm-fixture.mjs';
import {
  plantillaMensajeSchema,
  plantillasListaSchema,
  plantillaRenderRespuestaSchema,
} from '../packages/shared/dist/index.js';
/** @param {string} token */
async function listar(token) {
  const r = await pedir('GET', 'plantillas-mensaje', token);
  assert.equal(r.status, 200);
  return plantillasListaSchema.parse(await r.json()).datos;
}
test('plantillas: conserva siembra, renderiza datos autorizados y genera enlace sin enviar', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const plantillas = await listar(p.token);
  assert.equal(plantillas.length, 3);
  const f = plantillas.find((t) => t.clave === 'seguimiento');
  assert.ok(f);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE cliente SET whatsapp='+525555010101' WHERE id=$1", [c]),
  );
  const r = await pedir('POST', `plantillas-mensaje/${f.id}/render`, p.token, { cliente_id: c });
  assert.equal(r.status, 200);
  const mensaje = plantillaRenderRespuestaSchema.parse(await r.json());
  assert.match(mensaje.texto, /Cliente sintético CRM/);
  assert.ok(mensaje.enlace_whatsapp);
  const url = new URL(mensaje.enlace_whatsapp);
  assert.equal(url.hostname, 'wa.me');
  assert.equal(url.searchParams.get('text'), mensaje.texto);
  const cobro = plantillas.find((t) => t.clave === 'cobro');
  assert.ok(cobro);
  await error(
    await pedir('POST', `plantillas-mensaje/${cobro.id}/render`, p.token, { cliente_id: c }),
    400,
    'VALIDACION',
  );
});
test('plantillas: alta por canal, duplicados y edición de versión exacta', async () => {
  const p = await iniciar();
  const e = {
    clave: 'seguimiento',
    canal: 'correo',
    texto: '{{cliente}}, seguimiento de {{empresa}}.',
    activa: true,
  };
  const r = await pedir('POST', 'plantillas-mensaje', p.token, e);
  assert.equal(r.status, 201);
  const f = plantillaMensajeSchema.parse(await r.json());
  await error(await pedir('POST', 'plantillas-mensaje', p.token, e), 409, 'ESTADO_INVALIDO');
  assert.equal(
    (await pedir('PATCH', `plantillas-mensaje/${f.id}`, p.token, { version: 1, activa: false }))
      .status,
    200,
  );
  await error(
    await pedir('PATCH', `plantillas-mensaje/${f.id}`, p.token, { version: 1, texto: 'No' }),
    409,
    'VERSION_CONFLICT',
  );
  await error(
    await pedir('POST', `plantillas-mensaje/${f.id}/render`, p.token, {
      cliente_id: await padre(p),
    }),
    409,
    'ESTADO_INVALIDO',
  );
  for (const texto of ['{{constructor}}', '{{cliente', '{{desconocida}}'])
    await error(
      await pedir('POST', 'plantillas-mensaje', p.token, { ...e, texto }),
      400,
      'VALIDACION',
    );
});
test('plantillas: aislamiento de empresa, cliente y oposición al contacto', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const ca = await padre(a);
  const cb = await padre(b);
  const fa = (await listar(a.token)).find((f) => f.clave === 'seguimiento');
  const fb = (await listar(b.token)).find((f) => f.clave === 'seguimiento');
  assert.ok(fa && fb);
  await error(
    await pedir('POST', `plantillas-mensaje/${fa.id}/render`, b.token, { cliente_id: cb }),
    404,
    'NO_ENCONTRADO',
  );
  await error(
    await pedir('POST', `plantillas-mensaje/${fb.id}/render`, b.token, { cliente_id: ca }),
    404,
    'NO_ENCONTRADO',
  );
  await error(
    await pedir('PATCH', `plantillas-mensaje/${fa.id}`, b.token, { version: 1, texto: 'No' }),
    404,
    'NO_ENCONTRADO',
  );
  await enEmpresa(a.cuenta.id, () =>
    cliente.query('UPDATE cliente SET acepta_contacto=false WHERE id=$1', [ca]),
  );
  await error(
    await pedir('POST', `plantillas-mensaje/${fa.id}/render`, a.token, { cliente_id: ca }),
    403,
    'SIN_PERMISO',
  );
});
test('plantillas: vendedor renderiza solo clientes autorizados y no configura', async () => {
  const p = await iniciar('vendedor');
  const f = (await listar(p.token)).find((t) => t.clave === 'seguimiento');
  assert.ok(f);
  const propio = await padre(p);
  const ajeno = await padre(p, false);
  assert.equal(
    (await pedir('POST', `plantillas-mensaje/${f.id}/render`, p.token, { cliente_id: propio }))
      .status,
    200,
  );
  await error(
    await pedir('POST', `plantillas-mensaje/${f.id}/render`, p.token, { cliente_id: ajeno }),
    404,
    'NO_ENCONTRADO',
  );
  await error(
    await pedir('PATCH', `plantillas-mensaje/${f.id}`, p.token, { version: 1, texto: 'No' }),
    403,
    'SIN_PERMISO',
  );
});
for (const rol of /** @type {const} */ (['contador', 'caja_almacen']))
  test(`plantillas: ${rol} no tiene acceso por el plan`, async () => {
    const p = await iniciar(rol, 'negocio');
    await error(await pedir('GET', 'plantillas-mensaje', p.token), 403, 'SIN_PERMISO');
  });
test('plantillas: Gratis deniega la función y cuerpos no eligen datos financieros', async () => {
  const p = await iniciar('dueno', 'gratis');
  await error(await pedir('GET', 'plantillas-mensaje', p.token), 403, 'CAPACIDAD_NO_DISPONIBLE');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='inicio') WHERE empresa_id=$1",
      [p.cuenta.id],
    ),
  );
  const f = (await listar(p.token))[0];
  assert.ok(f);
  await error(
    await pedir('POST', `plantillas-mensaje/${f.id}/render`, p.token, {
      cliente_id: await padre(p),
      saldo: '0.01',
      empresa: 'Otra',
    }),
    400,
    'VALIDACION',
  );
});
