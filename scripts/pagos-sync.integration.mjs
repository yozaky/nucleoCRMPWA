import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearId, pagoCopiaSyncSchema } from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { iniciar, padre, enEmpresa, pedir } from './crm-fixture.mjs';
import { nota, entrada } from './pagos-fixture.mjs';
import { operacion, unico, rechazo } from './crm-sync-fixture.mjs';

test('cancelar por push restaura saldo una sola vez y conserva aplicaciones históricas', async () => {
  const p = await iniciar(),
    c = await padre(p),
    n = await nota(p, c),
    op = operacion('pago', 'registrar', {
      captura: entrada(c, { aplicaciones: [{ nota_venta_id: n.id, monto_aplicado: '40.01' }] }),
    });
  await unico(p.token, op);
  const cancelar = operacion(
    'pago',
    'cancelar',
    { motivo_cancelacion: 'Duplicado sintético' },
    op.entidad_id,
    1,
  );
  const r = await unico(p.token, cancelar);
  assert.equal(r.estado, 'ok');
  const copia = pagoCopiaSyncSchema.parse(r.datos);
  assert.equal(copia.estado, 'cancelado');
  assert.equal(copia.monto_aplicado, '0.00');
  assert.equal(copia.aplicaciones.length, 1);
  assert.deepEqual(await unico(p.token, cancelar), r);
  const vieja = await unico(p.token, { ...cancelar, op_id: crearId() });
  assert.equal(vieja.estado, 'conflicto');
  assert.equal(vieja.version, 2);
  const nc = await (await pedir('GET', 'notas-venta/' + n.id, p.token)).json();
  assert.equal(nc.nota_venta.saldo, '100.01');
});

test('caja y contador no pueden cancelar ni consultar un conflicto con ese comando', async () => {
  for (const rol of /** @type {const} */ (['caja_almacen', 'contador'])) {
    const p = await iniciar(rol, 'negocio');
    const id = crearId();
    rechazo(
      await unico(
        p.token,
        operacion('pago', 'cancelar', { motivo_cancelacion: 'Prueba de permiso' }, id, 99),
      ),
      'SIN_PERMISO',
    );
  }
});

test('push conserva identidad, folio, centavos y aplicaciones al repetir por op o recibo', async () => {
  const p = await iniciar(),
    c = await padre(p),
    n = await nota(p, c),
    op = operacion('pago', 'registrar', {
      captura: entrada(c, { aplicaciones: [{ nota_venta_id: n.id, monto_aplicado: '40.01' }] }),
    });
  const r = await unico(p.token, op);
  assert.equal(r.estado, 'ok');
  const copia = pagoCopiaSyncSchema.parse(r.datos);
  assert.equal(copia.id, op.entidad_id);
  assert.equal(copia.folio_recibo, 'REC-000001');
  assert.equal(copia.monto_aplicado, '40.01');
  assert.deepEqual(await unico(p.token, op), r);
  const otra = await unico(p.token, { ...op, op_id: crearId() });
  assert.equal(otra.estado, 'ok');
  assert.deepEqual(otra.datos, r.datos);
  const filas = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      'SELECT n.saldo::text saldo,(SELECT count(*)::int FROM pago WHERE empresa_id=$1) pagos,(SELECT count(*)::int FROM pago_aplicacion WHERE empresa_id=$1) abonos FROM nota_venta n WHERE empresa_id=$1 AND id=$2',
      [p.cuenta.id, n.id],
    ),
  );
  assert.deepEqual(filas.rows, [{ saldo: '60.00', pagos: 1, abonos: 1 }]);
  const cambio = { ...op, op_id: crearId(), datos: { captura: entrada(c, { monto: '40.02' }) } };
  rechazo(await unico(p.token, cambio), 'ESTADO_INVALIDO');
});

test('el rechazo de un pago no impide procesar el siguiente del lote', async () => {
  const p = await iniciar(),
    c = await padre(p);
  const invalida = operacion('pago', 'registrar', { captura: { ...entrada(c), monto: '0.00' } });
  rechazo(await unico(p.token, invalida), 'VALIDACION');
  const op = operacion('pago', 'registrar', { captura: entrada(c) }),
    r = await unico(p.token, op);
  assert.equal(r.estado, 'ok');
  assert.equal(pagoCopiaSyncSchema.parse(r.datos).folio_recibo, 'REC-000001');
});
