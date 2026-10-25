import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { app } from './auth-fixture.mjs';
import { iniciar, padre } from './crm-fixture.mjs';
import { entrada, pagar } from './pagos-fixture.mjs';
import {
  crearId,
  pagoDetalleSchema,
  pagoRegistrarEntradaSchema,
} from '../packages/shared/dist/index.js';
const req = createRequire(new URL('../apps/api/package.json', import.meta.url));
/** @type {typeof import('../apps/api/src/common/tenant-context.js')} */
const { TenantContext } = req('./dist/common/tenant-context.js');
/** @type {typeof import('../apps/api/src/pagos/pagos.service.js')} */
const { PagosService } = req('./dist/pagos/pagos.service.js');

test('la entrada interna conserva identidad, captura e idempotencia sin cambiar REST', async () => {
  const p = await iniciar(),
    c = await padre(p),
    id = crearId(),
    e = pagoRegistrarEntradaSchema.parse(entrada(c));
  const tenant = app.get(TenantContext),
    pagos = app.get(PagosService);
  const identidad = {
    usuario_id: p.cuenta.usuario_id,
    empresa_id: p.cuenta.id,
    membresia_id: p.cuenta.membresia_id,
    rol: 'dueno',
  };
  const registrar = (captura = e) =>
    tenant.ejecutar(identidad, () =>
      pagos.registrarSync(id, captura, { ip_truncada: null, request_id: null }),
    );
  const a = await registrar(),
    b = await registrar();
  assert.equal(a.pago.id, id);
  assert.deepEqual(a, b);
  await assert.rejects(registrar({ ...e, monto: '40.02' }), {
    name: 'ProblemException',
    status: 409,
  });
  const rest = await pagar(p, e);
  assert.equal(rest.status, 201);
  assert.notEqual(pagoDetalleSchema.parse(await rest.json()).pago.id, id);
  const captura = await registrar();
  assert.equal(captura.pago.folio_recibo, 'REC-000001');
  assert.equal('clave_idempotencia' in captura.pago, false);
});

test('un identificador ocupado no produce error SQL ni registra otro recibo', async () => {
  const p = await iniciar(),
    e = pagoRegistrarEntradaSchema.parse(entrada(await padre(p)));
  const r = await pagar(p, e),
    d = pagoDetalleSchema.parse(await r.json());
  await assert.rejects(
    app.get(TenantContext).ejecutar(
      {
        usuario_id: p.cuenta.usuario_id,
        empresa_id: p.cuenta.id,
        membresia_id: p.cuenta.membresia_id,
        rol: 'dueno',
      },
      () =>
        app.get(PagosService).registrarSync(d.pago.id, e, { ip_truncada: null, request_id: null }),
    ),
    { name: 'ProblemException', status: 409 },
  );
});
