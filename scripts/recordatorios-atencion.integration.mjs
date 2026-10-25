import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  crearId,
  recordatorioCobroSchema,
  recordatoriosCobroListaSchema,
} from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { iniciar, pedir, enEmpresa, error } from './crm-fixture.mjs';
import { pagar, entrada } from './pagos-fixture.mjs';
import { preparar, generar } from './recordatorios-fixture.mjs';
async function pendiente() {
  const f = await preparar();
  await enEmpresa(f.p.cuenta.id, () =>
    cliente.query("UPDATE cliente SET telefono='+525555555555' WHERE empresa_id=$1 AND id=$2", [
      f.p.cuenta.id,
      f.c,
    ]),
  );
  await generar(f.p);
  const lista = recordatoriosCobroListaSchema.parse(
    await (await pedir('GET', 'recordatorios-cobro?fecha=2026-10-25', f.p.token)).json(),
  );
  assert.ok(lista.datos[0]);
  return { ...f, recordatorio: lista.datos[0] };
}
/** @param {Awaited<ReturnType<typeof pendiente>>} f @param {number} [version] */
const marcar = (f, version = 1) =>
  pedir('POST', `recordatorios-cobro/${f.recordatorio.id}/marcar-enviado`, f.p.token, { version });
test('la persona confirma atención con versión y auditoría sin afirmar recepción', async () => {
  const f = await pendiente(),
    r = await marcar(f);
  assert.equal(r.status, 200, await r.clone().text());
  const d = recordatorioCobroSchema.parse(await r.json());
  assert.equal(d.estado, 'enviado');
  assert.equal(d.version, 2);
  assert.ok(d.atendido_en);
  await error(await marcar(f), 409, 'VERSION_CONFLICT');
  const repetida = await marcar(f, 2);
  assert.equal(repetida.status, 200);
  assert.deepEqual(await repetida.json(), d);
  await enEmpresa(f.p.cuenta.id, async () => {
    const a = await cliente.query(
      "SELECT usuario_id FROM bitacora_auditoria WHERE entidad_tipo='recordatorio_cobro' AND accion='actualizar'",
    );
    assert.deepEqual(a.rows, [{ usuario_id: f.p.cuenta.usuario_id }]);
  });
});
test('dos confirmaciones simultáneas actualizan una vez', async () => {
  const f = await pendiente(),
    r = await Promise.all([marcar(f), marcar(f)]);
  assert.deepEqual(r.map((r) => r.status).sort(), [200, 409]);
});
test('oposición posterior y pago completo impiden confirmar un mensaje anterior', async () => {
  const a = await pendiente();
  await enEmpresa(a.p.cuenta.id, () =>
    cliente.query('UPDATE cliente SET acepta_contacto=false WHERE empresa_id=$1 AND id=$2', [
      a.p.cuenta.id,
      a.c,
    ]),
  );
  await error(await marcar(a), 404, 'NO_ENCONTRADO');
  const b = await pendiente();
  assert.ok(b.notas[0]);
  assert.equal(
    (
      await pagar(
        b.p,
        entrada(b.c, {
          monto: '100.01',
          aplicaciones: [{ nota_venta_id: b.notas[0].id, monto_aplicado: '100.01' }],
        }),
      )
    ).status,
    201,
  );
  await error(await marcar(b), 404, 'NO_ENCONTRADO');
});
test('revalida suscripción, teléfono y plantilla y no admite una empresa del cuerpo', async () => {
  const f = await pendiente();
  await error(
    await pedir('POST', `recordatorios-cobro/${f.recordatorio.id}/marcar-enviado`, f.p.token, {
      version: 1,
      empresa_id: f.p.cuenta.id,
    }),
    400,
    'VALIDACION',
  );
  await enEmpresa(f.p.cuenta.id, () =>
    cliente.query('UPDATE cliente SET telefono=NULL WHERE empresa_id=$1 AND id=$2', [
      f.p.cuenta.id,
      f.c,
    ]),
  );
  await error(await marcar(f), 409, 'ESTADO_INVALIDO');
  await enEmpresa(f.p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [f.p.cuenta.id]),
  );
  await error(await marcar(f), 403, 'SIN_PERMISO');
});
test('otra empresa y el Contador no confirman recordatorios ajenos', async () => {
  const f = await pendiente(),
    b = await iniciar(),
    contador = await iniciar('contador', 'negocio');
  await error(
    await pedir('POST', `recordatorios-cobro/${f.recordatorio.id}/marcar-enviado`, b.token, {
      version: 1,
    }),
    404,
    'NO_ENCONTRADO',
  );
  await error(
    await pedir('POST', `recordatorios-cobro/${crearId()}/marcar-enviado`, contador.token, {
      version: 1,
    }),
    403,
    'SIN_PERMISO',
  );
});
