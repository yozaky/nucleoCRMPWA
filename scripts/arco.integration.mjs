import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { cliente, app } from './auth-fixture.mjs';
import { iniciar, pedir, error, enEmpresa, padre } from './crm-fixture.mjs';
import { crearArco, entradaArco, rutaArco } from './arco-fixture.mjs';
import { arcoDetalleSchema, arcoListaSchema } from '../packages/shared/dist/index.js';
test('alta estable conserva una solicitud y un evento; no aplica acciones al cliente', async () => {
  const p = await iniciar('dueno', 'gratis'),
    f = await crearArco(p);
  const repetida = await pedir('POST', rutaArco, p.token, f.entrada);
  assert.equal(repetida.status, 201);
  assert.deepEqual(arcoDetalleSchema.parse(await repetida.json()), f.detalle);
  assert.equal(f.detalle.historial.length, 1);
  assert.equal(f.detalle.solicitud.estado, 'recibida');
  assert.equal(f.detalle.solicitud.identidad_verificada_en, null);
  await error(
    await pedir('POST', rutaArco, p.token, { ...f.entrada, descripcion: 'Otra captura' }),
    409,
    'VERSION_CONFLICT',
  );
  await enEmpresa(p.cuenta.id, async () => {
    assert.equal((await cliente.query('SELECT id FROM solicitud_arco')).rowCount, 1);
    const c = await cliente.query('SELECT acepta_contacto,bloqueado_en FROM cliente WHERE id=$1', [
      f.cliente_id,
    ]);
    assert.equal(c.rows[0].acepta_contacto, true);
    assert.equal(c.rows[0].bloqueado_en, null);
    const eventos = await cliente.query(
      'SELECT cambios FROM bitacora_auditoria WHERE entidad_tipo=$1',
      ['solicitud_arco'],
    );
    assert.ok(eventos.rows.length);
    assert.ok(eventos.rows.every((f) => f.cambios === null));
  });
});
test('lista con cursor y filtros no entrega contacto o descripción; detalle privado sí', async () => {
  const p = await iniciar(),
    c = await padre(p);
  for (let n = 0; n < 3; n++) await crearArco(p, c);
  const r = await pedir(
    'GET',
    rutaArco + '?limit=2&estado=recibida&derecho=acceso&cliente_id=' + c,
    p.token,
  );
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  const a = arcoListaSchema.parse(await r.json());
  assert.equal(a.datos.length, 2);
  assert.ok(a.siguiente_cursor);
  assert.ok(a.datos.every((f) => !('contacto' in f) && !('descripcion' in f)));
  const b = arcoListaSchema.parse(
    await (await pedir('GET', rutaArco + '?limit=2&cursor=' + a.siguiente_cursor, p.token)).json(),
  );
  assert.equal(b.datos.length, 1);
  assert.equal(b.siguiente_cursor, null);
  assert.equal(new Set([...a.datos, ...b.datos].map((f) => f.id)).size, 3);
});
test('RLS, titular por empresa y contrato estricto impiden solicitudes ajenas', async () => {
  const p = await iniciar(),
    b = await iniciar(),
    f = await crearArco(p),
    c = await padre(b);
  await error(await pedir('GET', rutaArco + '/' + f.entrada.id, b.token), 404, 'NO_ENCONTRADO');
  await error(
    await pedir('POST', rutaArco, p.token, { ...(await entradaArco(p, c)) }),
    404,
    'NO_ENCONTRADO',
  );
  await error(
    await pedir('POST', rutaArco, p.token, {
      ...(await entradaArco(p, f.cliente_id)),
      empresa_id: b.cuenta.id,
    }),
    400,
    'VALIDACION',
  );
  const usuario = {
    ...(await entradaArco(p, f.cliente_id)),
    cliente_id: null,
    usuario_id: p.cuenta.usuario_id,
  };
  assert.equal((await pedir('POST', rutaArco, p.token, usuario)).status, 201);
  await error(
    await pedir('POST', rutaArco, b.token, {
      ...(await entradaArco(b, c)),
      cliente_id: null,
      usuario_id: p.cuenta.usuario_id,
    }),
    404,
    'NO_ENCONTRADO',
  );
  await enEmpresa(b.cuenta.id, async () =>
    assert.equal(
      (await cliente.query('SELECT id FROM solicitud_arco WHERE id=$1', [f.entrada.id])).rowCount,
      0,
    ),
  );
  await assert.rejects(
    enEmpresa(b.cuenta.id, () =>
      cliente.query(
        "INSERT INTO solicitud_arco(empresa_id,cliente_id,creado_por,derecho,solicitante,contacto,descripcion,fecha_limite) VALUES($1,$2,$3,'acceso','Sintético','Mostrador','Prueba',current_date)",
        [b.cuenta.id, f.cliente_id, b.cuenta.membresia_id],
      ),
    ),
    (e) => /** @type {{code:string}} */ (e).code === '23503',
  );
});
test('otros roles no administran y la suscripción vencida conserva solo consulta', async () => {
  for (const rol of /** @type {const} */ (['vendedor', 'caja_almacen', 'contador'])) {
    const p = await iniciar(rol, 'negocio');
    await error(await pedir('GET', rutaArco, p.token), 403, 'SIN_PERMISO');
  }
  const p = await iniciar(),
    f = await crearArco(p);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  assert.equal((await pedir('GET', rutaArco + '/' + f.entrada.id, p.token)).status, 200);
  await error(await pedir('POST', rutaArco, p.token, f.entrada), 403, 'SIN_PERMISO');
});
test('fallo de bitácora revierte alta y evento; la API no modifica ni borra historia', async () => {
  const p = await iniciar(),
    c = await padre(p),
    e = await entradaArco(p, c);
  const req = createRequire(import.meta.url);
  /** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
  const { BitacoraService } = req('../apps/api/dist/common/bitacora.service.js');
  const b = app.get(BitacoraService),
    original = b.registrar;
  b.registrar = () => {
    throw Error('Fallo sintético');
  };
  try {
    assert.equal((await pedir('POST', rutaArco, p.token, e)).status, 500);
  } finally {
    b.registrar = original;
  }
  await enEmpresa(p.cuenta.id, async () =>
    assert.equal((await cliente.query('SELECT id FROM solicitud_arco')).rowCount, 0),
  );
  await crearArco(p, c);
  for (const sql of [
    'UPDATE evento_arco SET comentario=NULL',
    'DELETE FROM evento_arco',
    'DELETE FROM solicitud_arco',
  ])
    await assert.rejects(
      enEmpresa(p.cuenta.id, () => cliente.query(sql)),
      (e) => /** @type {{code:string}} */ (e).code === '42501',
    );
});
