import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { app, cliente, origen } from './auth-fixture.mjs';
import { iniciar, padre, pedir, error, enEmpresa } from './crm-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import {
  calcularTotales,
  crearId,
  notaVentaDetalleSchema,
  notasVentaListaSchema,
} from '../packages/shared/dist/index.js';
const req = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/src/common/tenant-context.js')} */
const { TenantContext } = req(
  path.join(RAIZ_REPOSITORIO, 'apps/api/dist/common/tenant-context.js'),
);
/** @type {typeof import('../apps/api/src/notas-venta/notas-venta.service.js')} */
const { NotasVentaService } = req('./dist/notas-venta/notas-venta.service.js');
/** @type {typeof import('../apps/api/src/inventario/inventario.service.js')} */
const { InventarioService } = req(
  path.join(RAIZ_REPOSITORIO, 'apps/api/dist/inventario/inventario.service.js'),
);
/** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
const { BitacoraService } = req(
  path.join(RAIZ_REPOSITORIO, 'apps/api/dist/common/bitacora.service.js'),
);
/** @typedef {Awaited<ReturnType<typeof iniciar>>} Contexto */
/** @typedef {import('../packages/shared/dist/index.js').NotaVentaDetalle} Detalle */
const linea = (orden = 0) => ({
  orden,
  descripcion: 'Servicio sintético',
  unidad: 'Servicio',
  cantidad: '1.500',
  precio_unitario: '0.03',
  precio_incluye_iva: false,
  descuento_pct: '0',
  tasa_impuesto: '0.16',
});
test('el guardado interno conserva UUID local sin abrir la identidad elegible en REST', async () => {
  const p = await iniciar(),
    c = await padre(p),
    id = crearId();
  const identidad = {
    empresa_id: p.cuenta.id,
    usuario_id: p.cuenta.usuario_id,
    membresia_id: p.cuenta.membresia_id,
    rol: 'dueno',
  };
  const entrada = {
    cliente_id: c,
    fecha_emision: '2026-10-21',
    condicion_pago: /** @type {const} */ ('contado'),
    partidas: [linea()],
  };
  const servicio = app.get(NotasVentaService),
    tenant = app.get(TenantContext);
  const d = await tenant.ejecutar(identidad, () =>
    servicio.crear(entrada, { ip_truncada: null, request_id: null }, id, true),
  );
  assert.equal(d.nota_venta.id, id);
  assert.equal(d.nota_venta.folio, 'NV-000001');
  assert.equal(d.nota_venta.folio_local, 'Borrador local');
  assert.equal(d.partidas[0]?.nota_venta_id, id);
  assert.equal(d.partidas[0]?.empresa_id, p.cuenta.id);
  await error(
    await pedir('POST', 'notas-venta', p.token, { ...entrada, id: crearId() }),
    400,
    'VALIDACION',
  );
  await assert.rejects(
    tenant.ejecutar(identidad, () =>
      servicio.crear(entrada, { ip_truncada: null, request_id: null }, 'invalido', true),
    ),
  );
  const normal = await crear(p, { cliente_id: c });
  assert.equal(normal.nota_venta.folio, 'NV-000002');
  assert.equal(normal.nota_venta.folio_local, null);
});
/** @param {Contexto} p @param {Partial<import('../packages/shared/dist/index.js').NotaVentaCrearEntrada>} cambios */
async function crear(p, cambios = {}) {
  const c = cambios.cliente_id ?? (await padre(p));
  const r = await pedir('POST', 'notas-venta', p.token, {
    cliente_id: c,
    fecha_emision: '2026-10-21',
    condicion_pago: 'contado',
    partidas: [linea()],
    ...cambios,
  });
  assert.equal(r.status, 201, JSON.stringify(await r.clone().json()));
  return notaVentaDetalleSchema.parse(await r.json());
}
/** @param {Contexto} p @param {Detalle} d @param {string|undefined} clave @param {number} version */
function emitir(p, d, clave = crearId(), version = d.nota_venta.version) {
  return fetch(`${origen.replace(/\/auth$/, '')}/notas-venta/${d.nota_venta.id}/emitir`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${p.token}`,
      'Content-Type': 'application/json',
      ...(clave === undefined ? {} : { 'Idempotency-Key': clave }),
    },
    body: JSON.stringify({ version }),
  });
}
/** @param {Contexto} p @param {Detalle} d */
async function emitida(p, d) {
  const r = await emitir(p, d);
  assert.equal(r.status, 200, JSON.stringify(await r.clone().json()));
  return notaVentaDetalleSchema.parse(await r.json());
}
/** @param {Contexto} p @param {Detalle} d @param {number} version */
function cancelar(p, d, version = d.nota_venta.version) {
  return pedir('POST', `notas-venta/${d.nota_venta.id}/cancelar`, p.token, {
    version,
    motivo_cancelacion: 'El cliente canceló la entrega',
  });
}
/** @param {Contexto} p @param {string} stock */
async function producto(p, stock = '5') {
  const filas = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO producto(empresa_id,tipo,nombre,unidad_id,impuesto_id,precio_venta,costo,precio_incluye_iva,controla_inventario) SELECT $1,'producto','Producto sintético',u.id,i.id,20,12.34,false,true FROM unidad_medida u CROSS JOIN impuesto i WHERE i.empresa_id IS NULL AND i.clave='iva_16' ORDER BY u.id LIMIT 1 RETURNING id",
      [p.cuenta.id],
    ),
  );
  const a = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT id FROM almacen WHERE empresa_id=$1 AND es_principal', [p.cuenta.id]),
  );
  const id = String(filas.rows[0].id),
    almacen = String(a.rows[0].id);
  if (stock !== '0')
    await app.get(TenantContext).ejecutar(
      {
        empresa_id: p.cuenta.id,
        membresia_id: p.cuenta.membresia_id,
        usuario_id: p.cuenta.usuario_id,
        rol: 'dueno',
      },
      () =>
        app.get(InventarioService).registrarMovimiento({
          producto_id: id,
          almacen_id: almacen,
          tipo: 'entrada',
          cantidad: stock,
          clave_idempotencia: crearId(),
          ocurrio_en: new Date().toISOString(),
        }),
    );
  return { id, almacen };
}
/** @param {Contexto} p */
async function resumen(p) {
  return enEmpresa(p.cuenta.id, async () => {
    const m = await cliente.query(
      "SELECT count(*) FILTER(WHERE ref_tipo='nota_venta')::int movimientos,count(*) FILTER(WHERE revierte_a IS NOT NULL)::int reversos FROM movimiento_inventario WHERE empresa_id=$1",
      [p.cuenta.id],
    );
    const c = await cliente.query(
      'SELECT saldo_cache::text saldo FROM cliente WHERE empresa_id=$1 ORDER BY id',
      [p.cuenta.id],
    );
    const x = await cliente.query(
      'SELECT cantidad::text FROM existencia WHERE empresa_id=$1 ORDER BY id',
      [p.cuenta.id],
    );
    return {
      movimientos: m.rows[0].movimientos,
      reversos: m.rows[0].reversos,
      saldos: c.rows.map((c) => c.saldo),
      existencias: x.rows.map((x) => x.cantidad),
    };
  });
}

test('IVA 16, 8, cero y exento: centavos exactos, folio, filtros y paginación', async () => {
  const p = await iniciar(),
    partidas = [
      linea(),
      { ...linea(1), precio_incluye_iva: true, tasa_impuesto: '0.08' },
      { ...linea(2), tasa_impuesto: '0', descuento_pct: '12.5' },
      { ...linea(3), tasa_impuesto: '0', exento: true },
    ];
  const d = await crear(p, { partidas });
  assert.equal(d.nota_venta.folio, 'NV-000001');
  for (const k of /** @type {const} */ ([
    'total',
    'subtotal',
    'impuestos_total',
    'descuento_total',
  ]))
    assert.equal(d.nota_venta[k], calcularTotales(partidas)[k]);
  const otro = await crear(p, { cliente_id: d.nota_venta.cliente_id });
  const r = await pedir('GET', 'notas-venta?limit=1&estado=borrador&q=NV-', p.token);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const l = notasVentaListaSchema.parse(await r.json());
  assert.equal(l.datos[0]?.id, d.nota_venta.id);
  assert.ok(l.siguiente_cursor);
  const l2 = notasVentaListaSchema.parse(
    await (await pedir('GET', `notas-venta?limit=1&cursor=${l.siguiente_cursor}`, p.token)).json(),
  );
  assert.equal(l2.datos[0]?.id, otro.nota_venta.id);
  assert.equal(l2.siguiente_cursor, null);
});
test('editar por versión conserva folio, sustituye partidas y rechaza entrada inválida', async () => {
  const p = await iniciar(),
    d = await crear(p),
    ruta = `notas-venta/${d.nota_venta.id}`;
  const r = await pedir('PATCH', ruta, p.token, {
    version: 1,
    partidas: [{ ...linea(), cantidad: '2', precio_unitario: '10' }],
  });
  assert.equal(r.status, 200);
  const f = notaVentaDetalleSchema.parse(await r.json());
  assert.equal(f.nota_venta.total, '23.20');
  assert.equal(f.nota_venta.folio, d.nota_venta.folio);
  assert.notEqual(f.partidas[0]?.id, d.partidas[0]?.id);
  await error(
    await pedir('PATCH', ruta, p.token, { version: 1, notas: 'Obsoleta' }),
    409,
    'VERSION_CONFLICT',
  );
  for (const body of [
    { version: 2 },
    { version: 2, total: '1' },
    { version: 2, partidas: [] },
    { version: 2, partidas: [{ ...linea(), cantidad: '0' }] },
  ])
    await error(await pedir('PATCH', ruta, p.token, body), 400, 'VALIDACION');
});
test('RLS aísla notas, clientes y llaves compuestas entre empresas', async () => {
  const a = await iniciar(),
    b = await iniciar(),
    d = await crear(a),
    c = await padre(b);
  await error(await pedir('GET', `notas-venta/${d.nota_venta.id}`, b.token), 404, 'NO_ENCONTRADO');
  await error(
    await pedir('POST', 'notas-venta', a.token, {
      cliente_id: c,
      fecha_emision: '2026-10-21',
      condicion_pago: 'contado',
      partidas: [linea()],
    }),
    404,
    'NO_ENCONTRADO',
  );
  const sinContexto = await cliente.query('SELECT id FROM nota_venta');
  assert.equal(sinContexto.rowCount, 0);
  await assert.rejects(
    () =>
      enEmpresa(b.cuenta.id, () =>
        cliente.query(
          'INSERT INTO nota_venta_partida(empresa_id,nota_venta_id,orden,descripcion,unidad,cantidad,precio_unitario,importe,impuesto_monto,total_partida) VALUES($1,$2,0,$3,$4,1,1,1,0,1)',
          [b.cuenta.id, d.nota_venta.id, 'Ajena', 'Pieza'],
        ),
      ),
    { code: '23514' },
  );
  await assert.rejects(
    () =>
      enEmpresa(b.cuenta.id, () =>
        cliente.query(
          "INSERT INTO nota_venta(empresa_id,folio,cliente_id,fecha_emision) VALUES($1,'NV-009999',$2,'2026-10-21')",
          [b.cuenta.id, d.nota_venta.cliente_id],
        ),
      ),
    { code: '23503' },
  );
});
test('Caja crea y emite sin costos; Contador consulta sin modificar; Gratis no tiene ventas', async () => {
  for (const rol of /** @type {const} */ (['caja_almacen', 'vendedor'])) {
    const p = await iniciar(rol),
      d = await crear(p);
    assert.equal(Object.hasOwn(d.partidas[0] ?? {}, 'costo_unitario'), false);
    const f = await emitida(p, d);
    assert.equal(f.nota_venta.estado, 'emitida');
    assert.equal(Object.hasOwn(f.partidas[0] ?? {}, 'costo_unitario'), false);
    await error(await cancelar(p, f), 403, 'SIN_PERMISO');
  }
  const p = await iniciar('contador', 'negocio'),
    c = await padre(p);
  await error(
    await pedir('POST', 'notas-venta', p.token, {
      cliente_id: c,
      fecha_emision: '2026-10-21',
      condicion_pago: 'contado',
      partidas: [linea()],
    }),
    403,
    'SIN_PERMISO',
  );
  assert.equal((await pedir('GET', 'notas-venta', p.token)).status, 200);
  const gratis = await iniciar('dueno', 'gratis');
  await error(await pedir('GET', 'notas-venta', gratis.token), 403, 'CAPACIDAD_NO_DISPONIBLE');
});
test('vendedor solo opera sus clientes y sus notas; el autor controla borradores', async () => {
  const p = await iniciar('vendedor'),
    c = await padre(p, false);
  await error(
    await pedir('POST', 'notas-venta', p.token, {
      cliente_id: c,
      fecha_emision: '2026-10-21',
      condicion_pago: 'contado',
      partidas: [linea()],
    }),
    404,
    'NO_ENCONTRADO',
  );
  const original = await crear(p);
  const ajena = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO nota_venta(empresa_id,folio,cliente_id,vendedor_id,fecha_emision) VALUES($1,'NV-009999',$2,$3,'2026-10-21') RETURNING id",
      [p.cuenta.id, original.nota_venta.cliente_id, p.cuenta.membresia_id],
    ),
  );
  const d = { ...original, nota_venta: { ...original.nota_venta, id: String(ajena.rows[0].id) } };
  await error(
    await pedir('PATCH', `notas-venta/${d.nota_venta.id}`, p.token, { version: 1, notas: 'Ajena' }),
    403,
    'SIN_PERMISO',
  );
  await error(await emitir(p, d), 403, 'SIN_PERMISO');
});
test('folios concurrentes son únicos y consecutivos', async () => {
  const p = await iniciar(),
    c = await padre(p),
    filas = await Promise.all(Array.from({ length: 20 }, () => crear(p, { cliente_id: c })));
  assert.equal(new Set(filas.map((d) => d.nota_venta.folio)).size, 20);
  assert.deepEqual(
    filas.map((d) => d.nota_venta.folio).sort(),
    Array.from({ length: 20 }, (_, i) => `NV-${String(i + 1).padStart(6, '0')}`),
  );
});
test('veinte emisiones con la misma clave registran una venta, una salida y un saldo', async () => {
  const p = await iniciar(),
    prod = await producto(p),
    d = await crear(p, { partidas: [{ ...linea(), producto_id: prod.id, precio_unitario: '20' }] }),
    clave = crearId();
  const respuestas = await Promise.all(Array.from({ length: 20 }, () => emitir(p, d, clave)));
  for (const r of respuestas) {
    assert.equal(r.status, 200, JSON.stringify(await r.clone().json()));
    const f = notaVentaDetalleSchema.parse(await r.json());
    assert.equal(f.nota_venta.saldo, '34.80');
    assert.equal(f.partidas[0]?.costo_unitario, '12.34');
    assert.equal(Object.hasOwn(f.nota_venta, 'clave_emision'), false);
  }
  assert.deepEqual(await resumen(p), {
    movimientos: 1,
    reversos: 0,
    saldos: ['34.80'],
    existencias: ['3.500'],
  });
});
test('versiones y claves distintas no repiten emisión ni se reutilizan en otra nota', async () => {
  const p = await iniciar(),
    d = await crear(p),
    clave = crearId(),
    r = await emitir(p, d, clave);
  assert.equal(r.status, 200);
  const f = notaVentaDetalleSchema.parse(await r.json());
  await error(await emitir(p, d, clave, f.nota_venta.version), 409, 'ESTADO_INVALIDO');
  await error(await emitir(p, d, crearId()), 409, 'VERSION_CONFLICT');
  const otro = await crear(p);
  await error(await emitir(p, otro, clave), 409, 'ESTADO_INVALIDO');
  const falta = await fetch(
    `${origen.replace(/\/auth$/, '')}/notas-venta/${otro.nota_venta.id}/emitir`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${p.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: 1 }),
    },
  );
  await error(falta, 400, 'VALIDACION');
});
test('stock insuficiente revierte emisión completa; existencias negativas dependen de la empresa', async () => {
  const p = await iniciar(),
    prod = await producto(p, '0'),
    d = await crear(p, { partidas: [{ ...linea(), producto_id: prod.id, precio_unitario: '20' }] });
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE empresa SET permite_stock_negativo=false WHERE id=$1', [p.cuenta.id]),
  );
  await error(await emitir(p, d), 409, 'ESTADO_INVALIDO');
  assert.deepEqual(await resumen(p), {
    movimientos: 0,
    reversos: 0,
    saldos: ['0.00'],
    existencias: [],
  });
  const actual = notaVentaDetalleSchema.parse(
    await (await pedir('GET', `notas-venta/${d.nota_venta.id}`, p.token)).json(),
  );
  assert.deepEqual(actual, d);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE empresa SET permite_stock_negativo=true WHERE id=$1', [p.cuenta.id]),
  );
  await emitida(p, d);
  assert.deepEqual((await resumen(p)).existencias, ['-1.500']);
});
test('cancelar revierte inventario incluso con producto archivado y conserva la historia', async () => {
  const p = await iniciar(),
    prod = await producto(p),
    d = await emitida(
      p,
      await crear(p, { partidas: [{ ...linea(), producto_id: prod.id, precio_unitario: '20' }] }),
    );
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      'UPDATE producto SET activo=false,costo=99,precio_venta=200 WHERE empresa_id=$1 AND id=$2',
      [p.cuenta.id, prod.id],
    ),
  );
  const r = await cancelar(p, d);
  assert.equal(r.status, 200, JSON.stringify(await r.clone().json()));
  const f = notaVentaDetalleSchema.parse(await r.json());
  assert.equal(f.nota_venta.estado, 'cancelada');
  assert.equal(f.nota_venta.saldo, '0.00');
  assert.equal(f.partidas[0]?.costo_unitario, '12.34');
  assert.equal(f.partidas[0]?.precio_unitario, '20.00');
  await error(await cancelar(p, d), 409, 'VERSION_CONFLICT');
  assert.deepEqual(await resumen(p), {
    movimientos: 2,
    reversos: 1,
    saldos: ['0.00'],
    existencias: ['5.000'],
  });
});
test('crédito cruza meses y años; contado vence el mismo día; documentos sin importe quedan pagados', async () => {
  const p = await iniciar(),
    c = await padre(p);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE cliente SET dias_credito=15 WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      c,
    ]),
  );
  const credito = await emitida(
    p,
    await crear(p, { cliente_id: c, condicion_pago: 'credito', fecha_emision: '2026-12-25' }),
  );
  assert.equal(credito.nota_venta.fecha_vencimiento, '2027-01-09');
  const contado = await emitida(p, await crear(p, { cliente_id: c, fecha_emision: '2020-01-01' }));
  assert.equal(contado.nota_venta.fecha_vencimiento, '2020-01-01');
  assert.equal(contado.nota_venta.estatus_cobro, 'vencida');
  const cero = await emitida(
    p,
    await crear(p, { cliente_id: c, partidas: [{ ...linea(), precio_unitario: '0' }] }),
  );
  assert.equal(cero.nota_venta.estatus_cobro, 'pagada');
  assert.equal(cero.nota_venta.saldo, '0.00');
});
test('saldo del cliente suma notas emitidas y cancelar solo resta esa venta; pagos bloquean cancelación', async () => {
  const p = await iniciar(),
    c = await padre(p),
    a = await emitida(
      p,
      await crear(p, {
        cliente_id: c,
        partidas: [{ ...linea(), cantidad: '1', precio_unitario: '100' }],
      }),
    ),
    b = await emitida(
      p,
      await crear(p, {
        cliente_id: c,
        partidas: [{ ...linea(), cantidad: '1', precio_unitario: '50' }],
      }),
    );
  assert.deepEqual((await resumen(p)).saldos, ['174.00']);
  assert.equal((await cancelar(p, a)).status, 200);
  assert.deepEqual((await resumen(p)).saldos, ['58.00']);
  // Simula una aplicación hasta que T7.1 implemente pagos reales.
  const pago = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "UPDATE nota_venta SET total_pagado=1,saldo=total-1,estatus_cobro='parcial' WHERE empresa_id=$1 AND id=$2 RETURNING version",
      [p.cuenta.id, b.nota_venta.id],
    ),
  );
  await error(await cancelar(p, b, Number(pago.rows[0].version)), 409, 'ESTADO_INVALIDO');
});
test('fallo de bitácora revierte emisión y cancelación junto con inventario y saldo', async () => {
  const p = await iniciar(),
    prod = await producto(p),
    d = await crear(p, { partidas: [{ ...linea(), producto_id: prod.id, precio_unitario: '20' }] }),
    bitacora = app.get(BitacoraService),
    original = bitacora.registrar;
  bitacora.registrar = () => {
    throw new Error('Fallo sintético de bitácora');
  };
  try {
    assert.equal((await emitir(p, d)).status, 500);
  } finally {
    bitacora.registrar = original;
  }
  assert.deepEqual(await resumen(p), {
    movimientos: 0,
    reversos: 0,
    saldos: ['0.00'],
    existencias: ['5.000'],
  });
  const f = await emitida(p, d);
  bitacora.registrar = () => {
    throw new Error('Fallo sintético de bitácora');
  };
  try {
    assert.equal((await cancelar(p, f)).status, 500);
  } finally {
    bitacora.registrar = original;
  }
  assert.deepEqual(await resumen(p), {
    movimientos: 1,
    reversos: 0,
    saldos: ['34.80'],
    existencias: ['3.500'],
  });
});
test('base rechaza editar partidas y cabecera de una nota emitida', async () => {
  const p = await iniciar(),
    d = await emitida(p, await crear(p));
  await assert.rejects(() =>
    enEmpresa(p.cuenta.id, () =>
      cliente.query("UPDATE nota_venta SET notas='Alterada' WHERE empresa_id=$1 AND id=$2", [
        p.cuenta.id,
        d.nota_venta.id,
      ]),
    ),
  );
  await assert.rejects(() =>
    enEmpresa(p.cuenta.id, () =>
      cliente.query(
        'UPDATE nota_venta_partida SET precio_unitario=1 WHERE empresa_id=$1 AND nota_venta_id=$2',
        [p.cuenta.id, d.nota_venta.id],
      ),
    ),
  );
  await error(
    await pedir('PATCH', `notas-venta/${d.nota_venta.id}`, p.token, {
      version: d.nota_venta.version,
      notas: 'Alterada',
    }),
    409,
    'ESTADO_INVALIDO',
  );
});

test('emisiones y consultas concurrentes del mismo cliente mantienen la suma sin interbloqueos', async () => {
  const p = await iniciar(),
    c = await padre(p),
    notas = await Promise.all(
      Array.from({ length: 10 }, () =>
        crear(p, {
          cliente_id: c,
          partidas: [{ ...linea(), cantidad: '1', precio_unitario: '1' }],
        }),
      ),
    );
  const respuestas = await Promise.all(
    notas.map(async (d) => {
      const [r, lectura] = await Promise.all([
        emitir(p, d),
        pedir('GET', `notas-venta/${d.nota_venta.id}`, p.token),
      ]);
      assert.equal(lectura.status, 200);
      assert.equal(r.status, 200);
      return notaVentaDetalleSchema.parse(await r.json());
    }),
  );
  assert.deepEqual((await resumen(p)).saldos, ['11.60']);
  const cancelaciones = await Promise.all(respuestas.map((d) => cancelar(p, d)));
  assert.ok(cancelaciones.every((r) => r.status === 200));
  assert.deepEqual((await resumen(p)).saldos, ['0.00']);
});
