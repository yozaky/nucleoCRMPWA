import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { createRequire } from 'node:module';
import { app, cliente } from './auth-fixture.mjs';
import { iniciar, padre, pedir, error, enEmpresa } from './crm-fixture.mjs';
import { cotizacionDetalleSchema, cotizacionesListaSchema } from '../packages/shared/dist/index.js';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
const req = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
const { BitacoraService } = req(
  path.join(RAIZ_REPOSITORIO, 'apps/api/dist/common/bitacora.service.js'),
);
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {string} vigencia */
async function borrador(p, vigencia = '2099-12-31') {
  const c = await padre(p);
  const r = await pedir('POST', 'cotizaciones', p.token, {
    cliente_id: c,
    fecha_emision: '2026-10-21',
    vigencia_hasta: vigencia,
    partidas: [
      {
        orden: 0,
        descripcion: 'Servicio sintético',
        unidad: 'servicio',
        cantidad: '1.500',
        precio_unitario: '10.01',
        precio_incluye_iva: false,
        descuento_pct: '0',
        tasa_impuesto: '0.16',
      },
    ],
  });
  assert.equal(r.status, 201);
  return cotizacionDetalleSchema.parse(await r.json());
}
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {import('../packages/shared/dist/index.js').CotizacionDetalle} d @param {'enviar'|'aceptar'|'rechazar'} accion */
function cambiar(p, d, accion) {
  return pedir('POST', `cotizaciones/${d.cotizacion.id}/${accion}`, p.token, {
    version: d.cotizacion.version,
  });
}
test('enviar y aceptar conservan partidas, importes, marcas y actividad transaccional', async () => {
  const p = await iniciar();
  let d = await borrador(p);
  const total = d.cotizacion.total;
  await error(await cambiar(p, d, 'aceptar'), 409, 'ESTADO_INVALIDO');
  const s = await cambiar(p, d, 'enviar');
  assert.equal(s.status, 200);
  d = cotizacionDetalleSchema.parse(await s.json());
  assert.equal(d.cotizacion.estado, 'enviada');
  assert.ok(d.cotizacion.enviada_en);
  await error(
    await pedir('PATCH', `cotizaciones/${d.cotizacion.id}`, p.token, {
      version: d.cotizacion.version,
      condiciones: 'Intento sintético',
    }),
    409,
    'ESTADO_INVALIDO',
  );
  const a = await cambiar(p, d, 'aceptar');
  assert.equal(a.status, 200);
  d = cotizacionDetalleSchema.parse(await a.json());
  assert.equal(d.cotizacion.estado, 'aceptada');
  assert.ok(d.cotizacion.aceptada_en);
  assert.equal(d.cotizacion.total, total);
  assert.equal(d.partidas.length, 1);
  await error(await cambiar(p, d, 'rechazar'), 409, 'ESTADO_INVALIDO');
  const r = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT count(*) FROM actividad WHERE empresa_id=$1 AND ref_tipo='cotizacion' AND ref_id=$2",
      [p.cuenta.id, d.cotizacion.id],
    ),
  );
  assert.equal(r.rows[0].count, '2');
  await assert.rejects(
    enEmpresa(p.cuenta.id, () =>
      cliente.query("UPDATE cotizacion SET estado='borrador' WHERE empresa_id=$1 AND id=$2", [
        p.cuenta.id,
        d.cotizacion.id,
      ]),
    ),
    { code: '23514' },
  );
});
test('rechazar es terminal y cada transición exige versión estricta', async () => {
  const p = await iniciar();
  let d = await borrador(p);
  await error(
    await pedir('POST', `cotizaciones/${d.cotizacion.id}/enviar`, p.token, {
      version: 1,
      estado: 'aceptada',
    }),
    400,
    'VALIDACION',
  );
  const r = await cambiar(p, d, 'enviar');
  assert.equal(r.status, 200);
  const enviada = cotizacionDetalleSchema.parse(await r.json());
  await error(await cambiar(p, d, 'enviar'), 409, 'VERSION_CONFLICT');
  d = enviada;
  const rechazo = await cambiar(p, d, 'rechazar');
  assert.equal(rechazo.status, 200);
  d = cotizacionDetalleSchema.parse(await rechazo.json());
  assert.equal(d.cotizacion.estado, 'rechazada');
  await error(await cambiar(p, d, 'aceptar'), 409, 'ESTADO_INVALIDO');
});
test('veinte envíos concurrentes producen una transición y una actividad', async () => {
  const p = await iniciar(),
    d = await borrador(p);
  const r = await Promise.all(Array.from({ length: 20 }, () => cambiar(p, d, 'enviar')));
  assert.equal(r.filter((r) => r.status === 200).length, 1);
  for (const f of r.filter((r) => r.status !== 200)) await error(f, 409, 'VERSION_CONFLICT');
  const n = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT count(*) FROM actividad WHERE empresa_id=$1 AND ref_id=$2', [
      p.cuenta.id,
      d.cotizacion.id,
    ]),
  );
  assert.equal(n.rows[0].count, '1');
});
test('estados y búsquedas no filtran documentos de otra empresa ni otro vendedor', async () => {
  const a = await iniciar(),
    b = await iniciar(),
    d = await borrador(a);
  for (const accion of /** @type {const} */ (['enviar', 'aceptar', 'rechazar']))
    await error(await cambiar(b, d, accion), 404, 'NO_ENCONTRADO');
  await borrador(b);
  const lista = await pedir('GET', 'cotizaciones?q=Cliente', a.token);
  assert.equal(lista.status, 200);
  const filas = cotizacionesListaSchema.parse(await lista.json());
  assert.deepEqual(
    filas.datos.map((f) => f.id),
    [d.cotizacion.id],
  );
  assert.equal(filas.datos[0]?.cliente_nombre, d.cliente_nombre);
  const vendedor = await iniciar('vendedor'),
    propia = await borrador(vendedor);
  await enEmpresa(vendedor.cuenta.id, () =>
    cliente.query('UPDATE cotizacion SET vendedor_id=NULL WHERE empresa_id=$1 AND id=$2', [
      vendedor.cuenta.id,
      propia.cotizacion.id,
    ]),
  );
  await error(await cambiar(vendedor, propia, 'enviar'), 404, 'NO_ENCONTRADO');
});
test('Contador, Caja, Gratis y suscripción vencida no cambian estados', async () => {
  const p = await iniciar(),
    d = await borrador(p);
  for (const rol of /** @type {const} */ (['contador', 'caja_almacen'])) {
    const c = await iniciar(rol, 'negocio');
    await error(await cambiar(c, d, 'enviar'), 403, 'SIN_PERMISO');
  }
  const gratis = await iniciar('dueno', 'gratis');
  await error(await cambiar(gratis, d, 'enviar'), 403, 'CAPACIDAD_NO_DISPONIBLE');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  await error(await cambiar(p, d, 'enviar'), 403, 'SIN_PERMISO');
  assert.equal((await pedir('GET', `cotizaciones/${d.cotizacion.id}`, p.token)).status, 200);
});
test('la vigencia se compara con el día de la empresa y no permite aceptar ni rechazar vencidas', async () => {
  const p = await iniciar(),
    d = await borrador(p);
  const hoy = await enEmpresa(p.cuenta.id, async () => {
    await cliente.query("UPDATE empresa SET zona_horaria='Pacific/Kiritimati' WHERE id=$1", [
      p.cuenta.id,
    ]);
    return cliente.query(
      'SELECT ((now() AT TIME ZONE zona_horaria)::date-1)::text ayer FROM empresa WHERE id=$1',
      [p.cuenta.id],
    );
  });
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "UPDATE cotizacion SET fecha_emision=$3::date,vigencia_hasta=$3::date,estado='enviada',enviada_en=now() WHERE empresa_id=$1 AND id=$2",
      [p.cuenta.id, d.cotizacion.id, hoy.rows[0].ayer],
    ),
  );
  const r = await pedir('GET', `cotizaciones/${d.cotizacion.id}`, p.token),
    final = cotizacionDetalleSchema.parse(await r.json());
  await error(await cambiar(p, final, 'aceptar'), 409, 'ESTADO_INVALIDO');
  await error(await cambiar(p, final, 'rechazar'), 409, 'ESTADO_INVALIDO');
});
test('un fallo de auditoría revierte estado y actividad', async () => {
  const p = await iniciar(),
    d = await borrador(p),
    bitacora = app.get(BitacoraService),
    original = bitacora.registrar;
  try {
    bitacora.registrar = () => {
      throw new Error('Fallo sintético de auditoría.');
    };
    await error(await cambiar(p, d, 'enviar'), 500, 'ERROR_INTERNO');
  } finally {
    bitacora.registrar = original;
  }
  const r = await pedir('GET', `cotizaciones/${d.cotizacion.id}`, p.token),
    final = cotizacionDetalleSchema.parse(await r.json());
  assert.equal(final.cotizacion.estado, 'borrador');
  assert.equal(final.cotizacion.version, d.cotizacion.version);
  const n = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT count(*) FROM actividad WHERE empresa_id=$1 AND ref_id=$2', [
      p.cuenta.id,
      d.cotizacion.id,
    ]),
  );
  assert.equal(n.rows[0].count, '0');
});
test('enviar vuelve a comprobar los totales de las partidas', async () => {
  const p = await iniciar(),
    d = await borrador(p);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      'UPDATE cotizacion SET subtotal=100,impuestos_total=16,total=116 WHERE empresa_id=$1 AND id=$2',
      [p.cuenta.id, d.cotizacion.id],
    ),
  );
  const r = await pedir('GET', `cotizaciones/${d.cotizacion.id}`, p.token),
    final = cotizacionDetalleSchema.parse(await r.json());
  await error(await cambiar(p, final, 'enviar'), 409, 'ESTADO_INVALIDO');
});
