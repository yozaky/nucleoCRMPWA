import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { cliente, app } from './auth-fixture.mjs';
import { iniciar, pedir, error, enEmpresa, padre } from './crm-fixture.mjs';
import { crearArco, rutaArco } from './arco-fixture.mjs';
import { nota, pagar, entrada } from './pagos-fixture.mjs';
import { accesoDatosRespuestaSchema } from '../packages/shared/dist/index.js';
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {string} [cliente_id] */
async function preparar(p, cliente_id) {
  const f = await crearArco(p, cliente_id);
  const r = await pedir('PATCH', rutaArco + '/' + f.entrada.id, p.token, {
    version: 1,
    accion: 'verificar_identidad',
    confirmada: true,
    motivo: 'Verificación presencial declarada para prueba',
  });
  assert.equal(r.status, 200);
  return f;
}
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {string} c @param {string} solicitud_id @param {object} [periodo] */
function exportar(p, c, solicitud_id, periodo = {}) {
  return pedir('POST', `clientes/${c}/exportar-datos`, p.token, { solicitud_id, ...periodo });
}
test('proyección autorizada exacta excluye terceros, personal, texto libre y datos de otra cuenta', async () => {
  const p = await iniciar(),
    f = await preparar(p),
    otro = await padre(p),
    n = await nota(p, f.cliente_id);
  await nota(p, otro, '999.99');
  const pago = await pagar(
    p,
    entrada(f.cliente_id, { aplicaciones: [{ nota_venta_id: n.id, monto_aplicado: '40.01' }] }),
  );
  assert.equal(pago.status, 201, await pago.clone().text());
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query("UPDATE cliente SET correo='titular@ejemplo.invalid' WHERE id=$1", [
      f.cliente_id,
    ]);
    await cliente.query(
      "INSERT INTO contacto(empresa_id,cliente_id,nombre) VALUES($1,$2,'Tercero reservado sintético')",
      [p.cuenta.id, f.cliente_id],
    );
    await cliente.query(
      "INSERT INTO nota(empresa_id,cliente_id,autor_id,contenido) VALUES($1,$2,$3,'Texto confidencial de terceros')",
      [p.cuenta.id, f.cliente_id, p.cuenta.membresia_id],
    );
  });
  const r = await exportar(p, f.cliente_id, f.entrada.id);
  assert.equal(r.status, 200, await r.clone().text());
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  const d = accesoDatosRespuestaSchema.parse(await r.json());
  assert.equal(d.cliente.correo, 'titular@ejemplo.invalid');
  assert.equal(d.cliente.saldo, '60.00');
  assert.equal(d.documentos.length, 1);
  assert.equal(d.documentos[0]?.total, '100.01');
  assert.equal(d.pagos[0]?.monto, '40.01');
  for (const s of [
    '999.99',
    'Tercero reservado sintético',
    'Texto confidencial de terceros',
    'password_hash',
    'creado_por',
    'comprobante_archivo_id',
  ])
    assert.ok(!JSON.stringify(d).includes(s));
  assert.equal(d.exclusiones.length, 3);
  await enEmpresa(p.cuenta.id, async () => {
    const a = await cliente.query(
      "SELECT cambios FROM bitacora_auditoria WHERE entidad_tipo='datos_cliente'",
    );
    assert.equal(a.rowCount, 1);
    assert.equal(a.rows[0].cambios, null);
  });
});
test('exige identidad, solicitud de acceso del cliente y no acepta empresa impuesta', async () => {
  const p = await iniciar(),
    f = await crearArco(p),
    otro = await padre(p);
  await error(await exportar(p, f.cliente_id, f.entrada.id), 409, 'ESTADO_INVALIDO');
  await error(await exportar(p, otro, f.entrada.id), 404, 'NO_ENCONTRADO');
  await error(
    await exportar(p, f.cliente_id, f.entrada.id, { empresa_id: p.cuenta.id }),
    400,
    'VALIDACION',
  );
  const b = await iniciar();
  await error(await exportar(b, f.cliente_id, f.entrada.id), 404, 'NO_ENCONTRADO');
  const preparado = await preparar(p);
  await pedir('PATCH', rutaArco + '/' + preparado.entrada.id, p.token, {
    version: 2,
    accion: 'rechazar',
    resolucion: 'Solicitud rechazada en prueba',
  });
  await error(
    await exportar(p, preparado.cliente_id, preparado.entrada.id),
    409,
    'ESTADO_INVALIDO',
  );
});
test('fechas acotan documentos; vencida conserva exportación y contador no administra ARCO', async () => {
  const p = await iniciar(),
    f = await preparar(p);
  await nota(p, f.cliente_id, '100.01', '2026-10-01');
  await nota(p, f.cliente_id, '200.02', '2026-10-24');
  const respuesta = await exportar(p, f.cliente_id, f.entrada.id, {
    fecha_desde: '2026-10-20',
    fecha_hasta: '2026-10-24',
  });
  assert.equal(respuesta.status, 200, await respuesta.clone().text());
  const d = accesoDatosRespuestaSchema.parse(await respuesta.json());
  assert.equal(d.documentos.length, 1);
  assert.equal(d.documentos[0]?.total, '200.02');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  assert.equal((await exportar(p, f.cliente_id, f.entrada.id)).status, 200);
  const b = await iniciar('contador', 'negocio');
  await error(await exportar(b, f.cliente_id, f.entrada.id), 403, 'SIN_PERMISO');
});
test('no trunca secciones grandes ni devuelve una copia parcial', async () => {
  const p = await iniciar(),
    f = await preparar(p);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO direccion(empresa_id,cliente_id,tipo,calle) SELECT $1,$2,'entrega','Domicilio sintético '||n FROM generate_series(1,2001)n",
      [p.cuenta.id, f.cliente_id],
    ),
  );
  const r = await exportar(p, f.cliente_id, f.entrada.id);
  await error(r, 409, 'ESTADO_INVALIDO');
});
test('un fallo de auditoría impide entregar datos privados', async () => {
  const p = await iniciar(),
    f = await preparar(p),
    req = createRequire(import.meta.url);
  assert.equal((await exportar(p, f.cliente_id, f.entrada.id)).status, 200);
  /** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
  const { BitacoraService } = req('../apps/api/dist/common/bitacora.service.js');
  const b = app.get(BitacoraService),
    original = b.registrar;
  b.registrar = () => {
    throw Error('Fallo sintético');
  };
  try {
    const r = await exportar(p, f.cliente_id, f.entrada.id);
    assert.equal(r.status, 500);
    assert.ok(!JSON.stringify(await r.json()).includes('Cliente sintético'));
  } finally {
    b.registrar = original;
  }
});
