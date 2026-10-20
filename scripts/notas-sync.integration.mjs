import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { app, cliente } from './auth-fixture.mjs';
import { iniciar, pedir, padre, enEmpresa, error, descargar } from './crm-fixture.mjs';
import { operacion, unico, push, rechazo } from './crm-sync-fixture.mjs';
import { notaSchema, crearId } from '../packages/shared/dist/index.js';
const requireApi = createRequire(new URL('../apps/api/package.json', import.meta.url));
/** @type {typeof import('../apps/api/src/clientes/cliente-reglas.service.js')} */
const { ClienteReglasService } = requireApi('./dist/clientes/cliente-reglas.service.js');
test('sync notas: misma identidad, respuesta perdida y reenvío no duplican fila ni auditoría', async () => {
  const p = await iniciar('dueno', 'gratis');
  const c = await padre(p);
  const op = operacion('nota', 'crear', {
    cliente_id: c,
    contenido: ' Nota local ',
    fijada: false,
  });
  const a = await unico(p.token, op);
  assert.equal(a.estado, 'ok');
  assert.ok('datos' in a);
  const f = notaSchema.parse(a.datos);
  assert.equal(f.id, op.entidad_id);
  assert.equal(f.autor_id, p.cuenta.membresia_id);
  assert.equal(f.contenido, 'Nota local');
  const b = await unico(p.token, {
    ...op,
    datos: { cliente_id: crearId(), contenido: 'Cambiar no funciona', fijada: false },
  });
  assert.deepEqual(b, a);
  await enEmpresa(p.cuenta.id, async () => {
    assert.equal((await cliente.query('SELECT id FROM nota WHERE id=$1', [f.id])).rowCount, 1);
    assert.equal(
      (
        await cliente.query(
          "SELECT id FROM bitacora_auditoria WHERE entidad_tipo='nota' AND entidad_id=$1",
          [f.id],
        )
      ).rowCount,
      1,
    );
  });
  const d = await descargar(p.token);
  assert.ok(d.cambios.some((v) => v.id === op.entidad_id && v.accion === 'upsert'));
});
test('sync notas: solo agregado y colisión con identidad existente devuelven dato canónico', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const op = operacion('nota', 'crear', { cliente_id: c, contenido: 'Original', fijada: false });
  await unico(p.token, op);
  const r = await unico(
    p.token,
    operacion(
      'nota',
      'crear',
      { cliente_id: c, contenido: 'No reemplazar', fijada: true },
      op.entidad_id,
    ),
  );
  assert.equal(r.estado, 'conflicto');
  assert.ok('datos' in r);
  assert.equal(notaSchema.parse(r.datos).contenido, 'Original');
  for (const accion of ['actualizar', 'eliminar'])
    rechazo(
      await unico(p.token, operacion('nota', accion, { contenido: 'No' }, op.entidad_id, 1)),
      'ESTADO_INVALIDO',
    );
});
test('sync notas: rechazos de datos no impiden otra alta válida en el lote', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const bien = operacion('nota', 'crear', { cliente_id: c, contenido: 'Válida', fijada: false });
  const r = await push(p.token, [
    operacion('nota', 'crear', { cliente_id: c, contenido: '', fijada: false }),
    operacion('nota', 'crear', {
      cliente_id: c,
      contenido: 'No',
      fijada: false,
      autor_id: crearId(),
    }),
    bien,
  ]);
  assert.ok(r[0] && r[1] && r[2]);
  rechazo(r[0], 'VALIDACION');
  rechazo(r[1], 'VALIDACION');
  assert.equal(r[2].estado, 'ok');
});
test('sync notas: dos empresas y pérdida de alcance no exponen respuesta guardada', async () => {
  const a = await iniciar('vendedor', 'gratis');
  const c = await padre(a);
  const op = operacion('nota', 'crear', { cliente_id: c, contenido: 'Privada', fijada: false });
  await unico(a.token, op);
  const b = await iniciar();
  rechazo(
    await unico(
      b.token,
      operacion('nota', 'crear', { cliente_id: c, contenido: 'No', fijada: false }),
    ),
    'NO_ENCONTRADO',
  );
  await enEmpresa(a.cuenta.id, () =>
    cliente.query('UPDATE cliente SET responsable_id=NULL WHERE id=$1', [c]),
  );
  await error(await pedir('POST', 'sync/push', a.token, { operaciones: [op] }), 403, 'SIN_PERMISO');
});
for (const rol of /** @type {const} */ (['contador', 'caja_almacen']))
  test(`sync notas: ${rol} no puede agregar`, async () => {
    const p = await iniciar(rol, 'negocio');
    const c = await padre(p);
    rechazo(
      await unico(
        p.token,
        operacion('nota', 'crear', { cliente_id: c, contenido: 'No', fijada: false }),
      ),
      'SIN_PERMISO',
    );
  });
test('sync notas: una baja REST impide recuperar contenido antiguo al repetir', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const op = operacion('nota', 'crear', { cliente_id: c, contenido: 'Privada', fijada: false });
  await unico(p.token, op);
  assert.equal(
    (await pedir('DELETE', `clientes/${c}/notas/${op.entidad_id}`, p.token, { version: 1 })).status,
    200,
  );
  await error(await pedir('POST', 'sync/push', p.token, { operaciones: [op] }), 403, 'SIN_PERMISO');
});
test('sync notas: revalidar después de esperar no entrega una nota retirada durante la autorización', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const op = operacion('nota', 'crear', { cliente_id: c, contenido: 'Privada', fijada: false });
  await unico(p.token, op);
  const reglas = app.get(ClienteReglasService);
  const original = reglas.autorizarEscritura;
  reglas.autorizarEscritura = async () => {
    reglas.autorizarEscritura = original;
    await enEmpresa(p.cuenta.id, () =>
      cliente.query('UPDATE nota SET eliminado_en=now() WHERE id=$1', [op.entidad_id]),
    );
    return original.call(reglas);
  };
  try {
    await error(
      await pedir('POST', 'sync/push', p.token, { operaciones: [op] }),
      403,
      'SIN_PERMISO',
    );
  } finally {
    reglas.autorizarEscritura = original;
  }
});
