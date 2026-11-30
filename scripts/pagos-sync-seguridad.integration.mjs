import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearId } from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { iniciar, padre, enEmpresa, pedir, error } from './crm-fixture.mjs';
import { entrada } from './pagos-fixture.mjs';
import { operacion, unico, rechazo, push } from './crm-sync-fixture.mjs';

test('diez solicitudes concurrentes confirman un recibo, un resultado y una auditoría', async () => {
  const p = await iniciar(),
    op = operacion('pago', 'registrar', { captura: entrada(await padre(p)) });
  const resultados = await Promise.all(Array.from({ length: 10 }, () => unico(p.token, op)));
  assert.ok(resultados.every((r) => r.estado === 'ok'));
  for (const r of resultados) assert.deepEqual(r, resultados[0]);
  const r = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT (SELECT count(*)::int FROM pago WHERE empresa_id=$1) pagos,(SELECT count(*)::int FROM operacion_sync WHERE empresa_id=$1) operaciones,(SELECT count(*)::int FROM bitacora_auditoria WHERE empresa_id=$1 AND accion='crear' AND entidad_tipo='pago') auditorias",
      [p.cuenta.id],
    ),
  );
  assert.deepEqual(r.rows, [{ pagos: 1, operaciones: 1, auditorias: 1 }]);
});
test('la huella protege capturas aceptadas, conflictos y rechazos sin publicar su contenido', async () => {
  const p = await iniciar(),
    captura = entrada(await padre(p)),
    op = operacion('pago', 'registrar', { captura });
  await unico(p.token, op);
  await error(
    await pedir('POST', 'sync/push', p.token, {
      operaciones: [{ ...op, datos: { captura: { ...captura, monto: '99.00' } } }],
    }),
    409,
    'ESTADO_INVALIDO',
  );
  const cancelar = operacion(
    'pago',
    'cancelar',
    { motivo_cancelacion: 'Prueba sintética' },
    op.entidad_id,
    99,
  );
  assert.equal((await unico(p.token, cancelar)).estado, 'conflicto');
  await error(
    await pedir('POST', 'sync/push', p.token, { operaciones: [{ ...cancelar, base_version: 1 }] }),
    409,
    'ESTADO_INVALIDO',
  );
  const invalida = operacion('pago', 'registrar', {
    captura: { ...captura, monto: '0.00' },
  });
  rechazo(await unico(p.token, invalida), 'VALIDACION');
  await error(
    await pedir('POST', 'sync/push', p.token, { operaciones: [{ ...invalida, datos: op.datos }] }),
    409,
    'ESTADO_INVALIDO',
  );
});
test('la empresa, el cliente vigente y el permiso se revisan también en la repetición', async () => {
  const a = await iniciar(),
    b = await iniciar(),
    ca = await padre(a),
    cb = await padre(b),
    op = operacion('pago', 'registrar', { captura: entrada(ca) });
  await unico(a.token, op);
  rechazo(await unico(b.token, op), 'NO_ENCONTRADO');
  const otro = { ...op, op_id: crearId(), datos: { captura: entrada(cb) } };
  assert.equal((await unico(b.token, otro)).estado, 'ok');
  await enEmpresa(a.cuenta.id, () =>
    cliente.query(
      'UPDATE cliente SET acepta_contacto=false,bloqueado_en=now() WHERE empresa_id=$1 AND id=$2',
      [a.cuenta.id, ca],
    ),
  );
  await error(
    await pedir('POST', 'sync/push', a.token, { operaciones: [op] }),
    404,
    'NO_ENCONTRADO',
  );
  for (const rol of /** @type {const} */ (['contador', 'vendedor'])) {
    const p = await iniciar(rol, 'negocio');
    rechazo(
      await unico(p.token, operacion('pago', 'registrar', { captura: entrada(await padre(p)) })),
      'SIN_PERMISO',
    );
  }
});
test('un rechazo definitivo del plan se puede reemplazar con la misma captura de dinero', async () => {
  const p = await iniciar('dueno', 'gratis');
  const captura = entrada(await padre(p));
  const primero = operacion('pago', 'registrar', { captura });
  rechazo(await unico(p.token, primero), 'CAPACIDAD_NO_DISPONIBLE');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='inicio') WHERE empresa_id=$1",
      [p.cuenta.id],
    ),
  );
  const reintento = { ...primero, op_id: crearId(), reemplaza_op_id: primero.op_id };
  await error(
    await pedir('POST', 'sync/push', p.token, {
      operaciones: [{ ...reintento, datos: { captura: { ...captura, monto: '99.00' } } }],
    }),
    409,
    'ESTADO_INVALIDO',
  );
  assert.equal((await unico(p.token, reintento)).estado, 'ok');
  rechazo(await unico(p.token, primero), 'CAPACIDAD_NO_DISPONIBLE');
});
test('un rechazo funcional conserva el lote y un fallo de identidad revierte sus efectos previos', async () => {
  const p = await iniciar(),
    c = await padre(p),
    mala = operacion('pago', 'registrar', { captura: entrada(c, { monto: '0.00' }) }),
    buena = operacion('pago', 'registrar', { captura: entrada(c) });
  const r = await push(p.token, [mala, buena]);
  assert.ok(r[0]);
  rechazo(r[0], 'VALIDACION');
  assert.equal(r[1]?.estado, 'ok');
  const nueva = operacion('pago', 'registrar', { captura: entrada(c) });
  await error(
    await pedir('POST', 'sync/push', p.token, {
      operaciones: [nueva, { ...buena, base_version: 1 }],
    }),
    409,
    'ESTADO_INVALIDO',
  );
  await enEmpresa(p.cuenta.id, async () => {
    assert.equal(
      (
        await cliente.query('SELECT id FROM pago WHERE empresa_id=$1 AND id=$2', [
          p.cuenta.id,
          nueva.entidad_id,
        ])
      ).rowCount,
      0,
    );
  });
});
