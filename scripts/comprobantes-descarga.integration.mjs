import assert from 'node:assert/strict';
import { test } from 'node:test';
import { comprobanteRespuestaSchema, pagoDetalleSchema } from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { iniciar, padre, pedir, enEmpresa, error } from './crm-fixture.mjs';
import { pagar, entrada } from './pagos-fixture.mjs';
import { subirComprobante, pdfSintetico } from './comprobantes-fixture.mjs';
/** @param {Awaited<ReturnType<typeof iniciar>>} p */
async function recibo(p) {
  const c = await padre(p),
    r = await subirComprobante(p.token, c);
  assert.equal(r.status, 201);
  const f = comprobanteRespuestaSchema.parse(await r.json());
  const pago = await pagar(p, entrada(c, { comprobante_archivo_id: f.id }));
  assert.equal(pago.status, 201, await pago.clone().text());
  return { id: pagoDetalleSchema.parse(await pago.json()).pago.id, archivo: f.id };
}
test('descarga adjunta con integridad y cabeceras; nunca expone una ruta', async () => {
  const p = await iniciar(),
    f = await recibo(p),
    r = await pedir('GET', `pagos/${f.id}/comprobante`, p.token);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  assert.equal(r.headers.get('content-type'), 'application/pdf');
  assert.match(
    r.headers.get('content-disposition') ?? '',
    /^attachment; filename="comprobante.pdf"$/,
  );
  assert.match(r.headers.get('content-security-policy') ?? '', /sandbox/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), pdfSintetico);
  const b = await iniciar();
  await error(await pedir('GET', `pagos/${f.id}/comprobante`, b.token), 404, 'NO_ENCONTRADO');
  await error(await pedir('GET', `pagos/${f.id}/comprobante`), 401, 'NO_AUTENTICADO');
});
test('un cambio de rol y la pérdida de propiedad impiden descargar', async () => {
  const p = await iniciar(),
    f = await recibo(p);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE clave='contador' AND empresa_id IS NULL) WHERE empresa_id=$1",
      [p.cuenta.id],
    ),
  );
  // El token anterior ya no representa el rol vigente.
  await error(await pedir('GET', `pagos/${f.id}/comprobante`, p.token), 401, 'NO_AUTENTICADO');
  const v = await iniciar('vendedor');
  await enEmpresa(v.cuenta.id, () =>
    cliente.query('UPDATE membresia SET puede_cobrar=true WHERE empresa_id=$1', [v.cuenta.id]),
  );
  const r = await recibo(v);
  await enEmpresa(v.cuenta.id, () =>
    cliente.query('UPDATE cliente SET responsable_id=null WHERE empresa_id=$1', [v.cuenta.id]),
  );
  await error(await pedir('GET', `pagos/${r.id}/comprobante`, v.token), 404, 'NO_ENCONTRADO');
});
test('sin comprobante, archivo retirado o bytes corruptos no se entregan', async () => {
  const p = await iniciar(),
    c = await padre(p),
    r = await pagar(p, entrada(c));
  assert.equal(r.status, 201);
  const id = pagoDetalleSchema.parse(await r.json()).pago.id;
  await error(await pedir('GET', `pagos/${id}/comprobante`, p.token), 404, 'NO_ENCONTRADO');
  const f = await recibo(p);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE archivo SET sha256=repeat('0',64) WHERE empresa_id=$1 AND id=$2", [
      p.cuenta.id,
      f.archivo,
    ]),
  );
  await error(await pedir('GET', `pagos/${f.id}/comprobante`, p.token), 500, 'ERROR_INTERNO');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE archivo SET eliminado_en=now() WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      f.archivo,
    ]),
  );
  await error(await pedir('GET', `pagos/${f.id}/comprobante`, p.token), 404, 'NO_ENCONTRADO');
});
