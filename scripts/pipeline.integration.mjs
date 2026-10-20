import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cliente } from './auth-fixture.mjs';
import { iniciar, pedir, error, enEmpresa } from './crm-fixture.mjs';
import { etapasRespuestaSchema, crearId } from '../packages/shared/dist/index.js';
/** @param {string} token */
async function listar(token) {
  const r = await pedir('GET', 'pipeline/etapas', token);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  return etapasRespuestaSchema.parse(await r.json()).datos;
}
test('etapas: conserva las cinco sembradas y configura sin cambiar tipo, con versión exacta', async () => {
  const p = await iniciar();
  const filas = await listar(p.token);
  assert.equal(filas.length, 5);
  const e = filas[0];
  assert.ok(e);
  const entrada = {
    etapas: [{ id: e.id, version: e.version, nombre: 'Seguimiento', orden: 2, probabilidad: 30 }],
  };
  const r = await pedir('PATCH', 'pipeline/etapas', p.token, entrada);
  assert.equal(r.status, 200);
  const nueva = (await listar(p.token)).find((f) => f.id === e.id);
  assert.equal(nueva?.nombre, 'Seguimiento');
  assert.equal(nueva?.tipo, e.tipo);
  assert.equal(nueva?.version, 2);
  await error(await pedir('PATCH', 'pipeline/etapas', p.token, entrada), 409, 'VERSION_CONFLICT');
  await error(
    await pedir('PATCH', 'pipeline/etapas', p.token, {
      etapas: [{ ...entrada.etapas[0], id: crearId() }],
    }),
    404,
    'NO_ENCONTRADO',
  );
});
test('etapas: un lote con versión inválida revierte todos los cambios', async () => {
  const p = await iniciar();
  const f = await listar(p.token);
  const entradas = f.slice(0, 2).map((e, i) => ({
    id: e.id,
    version: i === 1 ? 999 : e.version,
    nombre: 'No persistir',
    orden: e.orden,
    probabilidad: e.probabilidad,
  }));
  await error(
    await pedir('PATCH', 'pipeline/etapas', p.token, { etapas: entradas }),
    409,
    'VERSION_CONFLICT',
  );
  assert.deepEqual(await listar(p.token), f);
});
test('etapas: dos empresas, autenticación, validación y datos de servidor', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const e = (await listar(a.token))[0];
  assert.ok(e);
  await error(await pedir('GET', 'pipeline/etapas'), 401, 'NO_AUTENTICADO');
  const datos = {
    id: e.id,
    version: 1,
    nombre: e.nombre,
    orden: e.orden,
    probabilidad: e.probabilidad,
  };
  await error(
    await pedir('PATCH', 'pipeline/etapas', b.token, { etapas: [datos] }),
    404,
    'NO_ENCONTRADO',
  );
  for (const entrada of [
    { etapas: [datos, datos] },
    { etapas: [{ ...datos, tipo: 'ganada' }] },
    { etapas: [{ ...datos, probabilidad: 101 }] },
    { etapas: [], empresa_id: a.cuenta.id },
  ])
    await error(await pedir('PATCH', 'pipeline/etapas', a.token, entrada), 400, 'VALIDACION');
});
for (const rol of /** @type {const} */ (['vendedor', 'contador', 'caja_almacen']))
  test(`etapas: permisos de ${rol}`, async () => {
    const p = await iniciar(rol, rol === 'contador' ? 'negocio' : 'inicio');
    const r = await pedir('GET', 'pipeline/etapas', p.token);
    if (rol === 'vendedor') {
      assert.equal(r.status, 200);
      const e = etapasRespuestaSchema.parse(await r.json()).datos[0];
      assert.ok(e);
      await error(
        await pedir('PATCH', 'pipeline/etapas', p.token, {
          etapas: [
            {
              id: e.id,
              version: 1,
              nombre: e.nombre,
              orden: e.orden,
              probabilidad: e.probabilidad,
            },
          ],
        }),
        403,
        'SIN_PERMISO',
      );
    } else await error(r, 403, 'SIN_PERMISO');
  });
test('etapas: Gratis deniega y vencida conserva lectura', async () => {
  const p = await iniciar('dueno', 'gratis');
  await error(await pedir('GET', 'pipeline/etapas', p.token), 403, 'CAPACIDAD_NO_DISPONIBLE');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='inicio'),estado='vencida' WHERE empresa_id=$1",
      [p.cuenta.id],
    ),
  );
  const e = (await listar(p.token))[0];
  assert.ok(e);
  await error(
    await pedir('PATCH', 'pipeline/etapas', p.token, {
      etapas: [
        { id: e.id, version: 1, nombre: e.nombre, orden: e.orden, probabilidad: e.probabilidad },
      ],
    }),
    403,
    'SIN_PERMISO',
  );
});
