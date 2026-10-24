import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cotizacionDetalleSchema,
  cotizacionWhatsappSchema,
} from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { iniciar, padre, pedir, enEmpresa } from './crm-fixture.mjs';

/** @param {Awaited<ReturnType<typeof iniciar>>} p */
async function preparar(p) {
  const c = await padre(p);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE cliente SET whatsapp='+525500000001',acepta_contacto=true WHERE id=$1", [
      c,
    ]),
  );
  const r = await pedir('POST', 'cotizaciones', p.token, {
    cliente_id: c,
    fecha_emision: '2026-10-23',
    partidas: [
      {
        orden: 0,
        descripcion: 'Servicio sintético',
        unidad: 'servicio',
        cantidad: '1.000',
        precio_unitario: '10.00',
        precio_incluye_iva: false,
        descuento_pct: '0',
        tasa_impuesto: '0.16',
      },
    ],
  });
  assert.equal(r.status, 201);
  return { c, d: cotizacionDetalleSchema.parse(await r.json()) };
}
test('prepara solo el enlace autorizado, conserva estado y no registra un envío', async () => {
  const p = await iniciar(),
    { d } = await preparar(p);
  const r = await pedir('POST', `cotizaciones/${d.cotizacion.id}/whatsapp`, p.token, {
    version: 1,
  });
  assert.equal(r.status, 200);
  const salida = cotizacionWhatsappSchema.parse(await r.json());
  assert.equal(salida.estado, 'disponible');
  assert.ok('enlace_whatsapp' in salida);
  const url = new URL(salida.enlace_whatsapp);
  assert.equal(url.origin, 'https://wa.me');
  assert.equal(url.pathname, '/525500000001');
  assert.ok(url.searchParams.get('text')?.includes('COT-000001 por $11.60 MXN'));
  const filas = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT estado,version,(SELECT count(*) FROM actividad WHERE tipo='whatsapp') mensajes FROM cotizacion WHERE id=$1",
      [d.cotizacion.id],
    ),
  );
  assert.deepEqual(filas.rows, [{ estado: 'borrador', version: 1, mensajes: '0' }]);
});
for (const caso of ['sin_consentimiento', 'sin_numero', 'numero_invalido'])
  test('el enlace no se entrega ante ' + caso, async () => {
    const p = await iniciar(),
      { c, d } = await preparar(p);
    await enEmpresa(p.cuenta.id, () =>
      cliente.query('UPDATE cliente SET acepta_contacto=$2,whatsapp=$3 WHERE id=$1', [
        c,
        caso !== 'sin_consentimiento',
        caso === 'sin_numero'
          ? null
          : caso === 'numero_invalido'
            ? '+520000000000'
            : '+525500000001',
      ]),
    );
    const r = await pedir('POST', `cotizaciones/${d.cotizacion.id}/whatsapp`, p.token, {
      version: 1,
    });
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { estado: caso });
  });
test('versión antigua y otra empresa no reciben el enlace', async () => {
  const p = await iniciar(),
    otra = await iniciar(),
    { d } = await preparar(p);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "UPDATE cotizacion SET notas_internas='Cambio sintético posterior.' WHERE id=$1",
      [d.cotizacion.id],
    ),
  );
  const conflicto = await pedir('POST', `cotizaciones/${d.cotizacion.id}/whatsapp`, p.token, {
    version: 1,
  });
  assert.equal(conflicto.status, 409);
  const ajena = await pedir('POST', `cotizaciones/${d.cotizacion.id}/whatsapp`, otra.token, {
    version: 1,
  });
  assert.equal(ajena.status, 404);
});
test('solo los roles con escritura comercial preparan mensajes', async () => {
  for (const rol of /** @type {const} */ (['vendedor', 'contador', 'caja_almacen'])) {
    const p = await iniciar(rol, rol === 'contador' ? 'negocio' : 'inicio'),
      c = await padre(p);
    const id = await enEmpresa(p.cuenta.id, async () => {
      await cliente.query(
        "UPDATE cliente SET whatsapp='+525500000001',acepta_contacto=true WHERE id=$1",
        [c],
      );
      const r = await cliente.query(
        "INSERT INTO cotizacion(empresa_id,cliente_id,vendedor_id,creado_por,folio,fecha_emision) VALUES($1,$2,$3,$3,'COT-000001','2026-10-23') RETURNING id",
        [p.cuenta.id, c, p.cuenta.membresia_id],
      );
      await cliente.query(
        "INSERT INTO cotizacion_partida(empresa_id,cotizacion_id,orden,descripcion,unidad,cantidad,precio_unitario,precio_incluye_iva,descuento_pct,tasa_impuesto,importe,impuesto_monto,total_partida) VALUES($1,$2,0,'Servicio sintético sin cargo','servicio',1,0,false,0,0.16,0,0,0)",
        [p.cuenta.id, r.rows[0].id],
      );
      return r.rows[0].id;
    });
    const r = await pedir('POST', `cotizaciones/${id}/whatsapp`, p.token, {
      version: 1,
    });
    assert.equal(r.status, rol === 'vendedor' ? 200 : 403);
  }
});

test('la oposición vigente y el plan en consulta se vuelven a comprobar en cada solicitud', async () => {
  const p = await iniciar(),
    { c, d } = await preparar(p);
  const ruta = 'cotizaciones/' + d.cotizacion.id + '/whatsapp';
  assert.equal((await pedir('POST', ruta, p.token, { version: 1 })).status, 200);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE cliente SET acepta_contacto=false WHERE id=$1', [c]),
  );
  const opuesto = await pedir('POST', ruta, p.token, { version: 1 });
  assert.deepEqual(await opuesto.json(), { estado: 'sin_consentimiento' });
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  assert.equal((await pedir('POST', ruta, p.token, { version: 1 })).status, 403);
});
