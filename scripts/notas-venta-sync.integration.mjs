import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cliente, origen } from './auth-fixture.mjs';
import { iniciar, padre, pedir, enEmpresa, descargar } from './crm-fixture.mjs';
import {
  crearId,
  notaVentaCopiaSyncSchema,
  syncPushRespuestaSchema,
} from '../packages/shared/dist/index.js';

test('sync protege notas emitidas y devuelve su copia sin costos ante versión anterior', async () => {
  const p = await iniciar(),
    op = operacion(await padre(p));
  await push(p, [op]);
  const r = await fetch(`${origen.replace(/\/auth$/, '')}/notas-venta/${op.entidad_id}/emitir`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${p.token}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': crearId(),
    },
    body: JSON.stringify({ version: 1 }),
  });
  assert.equal(r.status, 200, await r.clone().text());
  const [rechazo] = await push(p, [edicion(op, 2, 'No editar.')]);
  assert.equal(rechazo?.estado, 'rechazada');
  assert.equal(rechazo?.code, 'ESTADO_INVALIDO');
  const [conflicto] = await push(p, [edicion(op, 1, 'Versión anterior.')]);
  assert.equal(conflicto?.estado, 'conflicto');
  const copia = notaVentaCopiaSyncSchema.parse(conflicto?.datos);
  assert.equal(copia.estado, 'emitida');
  assert.ok(copia.partidas.every((p) => !('costo_unitario' in p)));
});

test('la edición sync de una conversión conserva partidas históricas y solo cambia cabecera', async () => {
  const p = await iniciar(),
    c = await padre(p),
    base = captura(c);
  const r = await pedir('POST', 'pedidos', p.token, {
    cliente_id: c,
    fecha_pedido: base.fecha_emision,
    partidas: base.partidas,
  });
  assert.equal(r.status, 201);
  const pedido = await r.json();
  const confirmar = await pedir('POST', `pedidos/${pedido.pedido.id}/confirmar`, p.token, {
    version: 1,
  });
  assert.equal(confirmar.status, 200);
  const convertido = await pedir('POST', `pedidos/${pedido.pedido.id}/convertir-a-nota`, p.token, {
    version: 2,
    condicion_pago: 'contado',
  });
  assert.equal(convertido.status, 201, await convertido.clone().text());
  const nota = await convertido.json();
  const alta = { ...operacion(c), entidad_id: nota.nota_venta.id };
  const e = edicion(alta, 1, 'Cabecera permitida.');
  const [ok] = await push(p, [e]);
  assert.equal(ok?.estado, 'ok');
  const copia = notaVentaCopiaSyncSchema.parse(ok?.datos);
  assert.equal(copia.notas, 'Cabecera permitida.');
  assert.equal(copia.partidas[0]?.id, nota.partidas[0].id);
  assert.equal(copia.partidas[0]?.pedido_partida_id, nota.partidas[0].pedido_partida_id);
  const cambio = edicion(alta, 2, 'Cambio prohibido.');
  assert.ok(cambio.datos.captura.partidas[0]);
  cambio.datos.captura.partidas[0].precio_unitario = '90.00';
  const [error] = await push(p, [cambio]);
  assert.equal(error?.estado, 'rechazada');
  assert.equal(error?.code, 'ESTADO_INVALIDO');
  const otra = {
    ...edicion(alta, 2, 'Otro cliente.'),
    datos: { captura: { ...base, cliente_id: await padre(p) } },
  };
  const [ajeno] = await push(p, [otra]);
  assert.ok(ajeno && 'code' in ajeno);
  assert.equal(ajeno?.code, 'ESTADO_INVALIDO');
});

/** @param {string} cliente_id */
function captura(cliente_id) {
  return {
    cliente_id,
    fecha_emision: '2026-10-21',
    condicion_pago: 'contado',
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
  };
}
/** @param {string} clienteId */
function operacion(clienteId) {
  return {
    op_id: crearId(),
    entidad: 'nota_venta',
    entidad_id: crearId(),
    tipo: 'nota_venta.crear',
    base_version: null,
    datos: { captura: captura(clienteId) },
    creada_en: new Date().toISOString(),
  };
}
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {unknown[]} operaciones */
async function push(p, operaciones) {
  const r = await pedir('POST', 'sync/push', p.token, { operaciones });
  assert.equal(r.status, 200, await r.clone().text());
  return syncPushRespuestaSchema.parse(await r.json()).resultados;
}
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {ReturnType<typeof operacion>} op */
async function emitirSync(p, op) {
  const r = await fetch(`${origen.replace(/\/auth$/, '')}/notas-venta/${op.entidad_id}/emitir`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${p.token}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': crearId(),
    },
    body: JSON.stringify({ version: 1 }),
  });
  assert.equal(r.status, 200, await r.clone().text());
  return r.json();
}

test('pull agrega cambios de partidas sin exigir un cambio de versión en la cabecera', async () => {
  const p = await iniciar(),
    op = operacion(await padre(p));
  await push(p, [op]);
  const inicial = await descargar(p.token);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "UPDATE nota_venta_partida SET descripcion='Descripción actualizada' WHERE nota_venta_id=$1",
      [op.entidad_id],
    ),
  );
  const delta = await descargar(p.token, 'pull', inicial.cursor, 2);
  const cambio = delta.cambios.find((c) => c.entidad === 'nota_venta' && c.id === op.entidad_id);
  const copia = notaVentaCopiaSyncSchema.parse(cambio?.datos);
  assert.equal(copia.version, 1);
  assert.equal(copia.partidas[0]?.descripcion, 'Descripción actualizada');
  assert.equal(copia.total, '17.42');
  assert.ok(cambio?.marca);
});

test('pull conserva emisión y saldos exactos dentro de una copia completa sin costos', async () => {
  const p = await iniciar(),
    op = operacion(await padre(p));
  await push(p, [op]);
  const inicial = await descargar(p.token);
  await emitirSync(p, op);
  const emitida = await descargar(p.token, 'pull', inicial.cursor);
  const cambio = emitida.cambios.find((c) => c.entidad === 'nota_venta' && c.id === op.entidad_id);
  const copia = notaVentaCopiaSyncSchema.parse(cambio?.datos);
  assert.equal(copia.estado, 'emitida');
  assert.equal(copia.saldo, '17.42');
  // Simula el saldo confirmado por el futuro módulo de pagos, sin implementar su comando.
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE nota_venta SET total_pagado=1,saldo=total-1 WHERE id=$1', [
      op.entidad_id,
    ]),
  );
  const delta = await descargar(p.token, 'pull', emitida.cursor);
  const saldo = notaVentaCopiaSyncSchema.parse(
    delta.cambios.find((c) => c.entidad === 'nota_venta' && c.id === op.entidad_id)?.datos,
  );
  assert.equal(saldo.total_pagado, '1.00');
  assert.equal(saldo.saldo, '16.42');
  assert.equal(saldo.partidas[0]?.precio_unitario, '10.01');
  assert.ok(!JSON.stringify(saldo).includes('costo_unitario'));
});

test('el bloqueo del cliente retira su nota sin entregar datos personales', async () => {
  const p = await iniciar(),
    c = await padre(p),
    op = operacion(c);
  await push(p, [op]);
  const inicio = await descargar(p.token);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE cliente SET bloqueado_en=now() WHERE id=$1', [c]),
  );
  const delta = await descargar(p.token, 'pull', inicio.cursor);
  const baja = delta.cambios.find((c) => c.entidad === 'nota_venta' && c.id === op.entidad_id);
  assert.ok(baja);
  assert.equal(baja.accion, 'delete');
  assert.equal(baja.datos, null);
  assert.deepEqual(Object.keys(baja).sort(), [
    'accion',
    'datos',
    'entidad',
    'id',
    'marca',
    'version',
  ]);
});

test('reasignar una nota invalida el cursor del vendedor y la revisión interna no se exporta', async () => {
  const p = await iniciar('vendedor'),
    op = operacion(await padre(p));
  await push(p, [op]);
  const inicio = await descargar(p.token);
  await push(p, [edicion(op, 1, 'Edición ordinaria.')]);
  const delta = await descargar(p.token, 'pull', inicio.cursor);
  assert.ok(delta.cambios.some((c) => c.entidad === 'nota_venta'));
  assert.ok(delta.cambios.every((c) => !c.datos || !('revision_alcance' in c.datos)));
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE nota_venta SET vendedor_id=NULL,revision_alcance=900 WHERE id=$1', [
      op.entidad_id,
    ]),
  );
  const filas = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT revision_alcance FROM nota_venta WHERE id=$1', [op.entidad_id]),
  );
  assert.equal(filas.rows[0].revision_alcance, 2);
  const r = await pedir('GET', 'sync/pull?cursor=' + encodeURIComponent(delta.cursor), p.token);
  assert.equal(r.status, 409);
  assert.equal((await r.json()).code, 'ESTADO_INVALIDO');
  assert.equal(
    (await descargar(p.token)).cambios.some((c) => c.entidad === 'nota_venta'),
    false,
  );
});

test('la ventana histórica conserva deuda antigua y retira la nota al cancelarse', async () => {
  const p = await iniciar(),
    op = operacion(await padre(p));
  op.datos.captura.fecha_emision = '2025-01-01';
  await push(p, [op]);
  await emitirSync(p, op);
  const inicio = await descargar(p.token);
  assert.ok(inicio.cambios.some((c) => c.entidad === 'nota_venta' && c.id === op.entidad_id));
  const r = await pedir('POST', `notas-venta/${op.entidad_id}/cancelar`, p.token, {
    version: 2,
    motivo_cancelacion: 'Cancelación sintética',
  });
  assert.equal(r.status, 200, await r.clone().text());
  const delta = await descargar(p.token, 'pull', inicio.cursor);
  const baja = delta.cambios.find((c) => c.entidad === 'nota_venta' && c.id === op.entidad_id);
  assert.equal(baja?.accion, 'delete');
  assert.equal(baja?.datos, null);
  assert.equal(
    (await descargar(p.token)).cambios.some((c) => c.entidad === 'nota_venta'),
    false,
  );
});
test('alta sync conserva UUID, asigna folio oficial y repite la respuesta sin duplicar partidas', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const op = operacion(c);
  const [resultado] = await push(p, [op]);
  assert.ok(resultado);
  assert.equal(resultado.estado, 'ok');
  const copia = notaVentaCopiaSyncSchema.parse(resultado.datos);
  assert.equal(copia.id, op.entidad_id);
  assert.equal(copia.folio, 'NV-000001');
  assert.equal(copia.folio_local, 'Borrador local');
  assert.equal(copia.total, '17.42');
  assert.equal(copia.partidas.length, 1);
  assert.deepEqual(await push(p, [op]), [resultado]);
  const r = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT (SELECT count(*)::int FROM nota_venta) documentos,(SELECT count(*)::int FROM nota_venta_partida) partidas,(SELECT count(*)::int FROM operacion_sync WHERE entidad_tipo='nota_venta') operaciones",
    ),
  );
  assert.deepEqual(r.rows, [{ documentos: 1, partidas: 1, operaciones: 1 }]);
});
test('una operación de otra empresa no puede vincular al cliente ajeno', async () => {
  const a = await iniciar(),
    b = await iniciar();
  const c = await padre(a);
  const [r] = await push(b, [operacion(c)]);
  assert.equal(r?.estado, 'rechazada');
  assert.ok(r && 'code' in r);
  assert.equal(r.code, 'NO_ENCONTRADO');
});
/** @param {ReturnType<typeof operacion>} alta @param {number} version @param {string} texto */
function edicion(alta, version, texto) {
  return {
    ...alta,
    op_id: crearId(),
    tipo: 'nota_venta.actualizar',
    base_version: version,
    datos: { captura: { ...alta.datos.captura, notas: texto } },
  };
}
test('editar por sync sustituye la captura de forma atómica y conserva folio e identidad', async () => {
  const p = await iniciar();
  const op = operacion(await padre(p));
  await push(p, [op]);
  const editar = edicion(op, 1, 'Entrega editada sin conexión.');
  const primera = op.datos.captura.partidas[0];
  assert.ok(primera);
  editar.datos.captura.partidas = [{ ...primera, precio_unitario: '20.01' }];
  const [r] = await push(p, [editar]);
  assert.ok(r);
  assert.equal(r.estado, 'ok');
  const d = notaVentaCopiaSyncSchema.parse(r.datos);
  assert.equal(d.version, 2);
  assert.equal(d.id, op.entidad_id);
  assert.equal(d.folio, 'NV-000001');
  assert.equal(d.notas, 'Entrega editada sin conexión.');
  assert.equal(d.total, '34.82');
  assert.deepEqual(await push(p, [editar]), [r]);
  const filas = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT eliminado_en FROM nota_venta_partida WHERE nota_venta_id=$1', [
      op.entidad_id,
    ]),
  );
  assert.equal(filas.rowCount, 2);
  assert.equal(filas.rows.filter((f) => f.eliminado_en === null).length, 1);
});
test('dos ediciones con la misma base producen un cambio y un conflicto con copia oficial', async () => {
  const p = await iniciar();
  const op = operacion(await padre(p));
  await push(p, [op]);
  const a = edicion(op, 1, 'Propuesta A.'),
    b = edicion(op, 1, 'Propuesta B.');
  const resultados = (await Promise.all([push(p, [a]), push(p, [b])])).flat();
  assert.deepEqual(resultados.map((r) => r.estado).sort(), ['conflicto', 'ok']);
  const conflicto = resultados.find((r) => r.estado === 'conflicto');
  assert.ok(conflicto);
  const copia = notaVentaCopiaSyncSchema.parse(conflicto.datos);
  assert.equal(copia.version, 2);
  assert.ok(['Propuesta A.', 'Propuesta B.'].includes(copia.notas ?? ''));
  assert.deepEqual(await push(p, [conflicto.op_id === a.op_id ? a : b]), [conflicto]);
});

for (const rol of /** @type {const} */ (['dueno', 'vendedor', 'caja_almacen', 'contador']))
  test('bootstrap de notas entrega copias completas sin costos: ' + rol, async () => {
    const p = await iniciar(rol, 'negocio'),
      c = await padre(p);
    if (rol !== 'contador') assert.equal((await push(p, [operacion(c)]))[0]?.estado, 'ok');
    const pagina = await descargar(p.token, 'bootstrap', null, 2);
    assert.ok(pagina.entidades.includes('nota_venta'));
    assert.ok(!pagina.entidades.includes('nota_venta_partida'));
    const cambios = pagina.cambios.filter((c) => c.entidad === 'nota_venta');
    assert.equal(cambios.length, rol === 'contador' ? 0 : 1);
    for (const cambio of cambios) {
      const copia = notaVentaCopiaSyncSchema.parse(cambio.datos);
      assert.equal(copia.partidas.length, 1);
      assert.equal(copia.cliente_nombre, 'Cliente sintético CRM');
      assert.ok(copia.partidas.every((p) => !('costo_unitario' in p)));
    }
  });
test('bootstrap excluye notas fuera del alcance y conserva borradores históricos', async () => {
  const p = await iniciar('vendedor'),
    op = operacion(await padre(p));
  op.datos.captura.fecha_emision = '2025-01-01';
  await push(p, [op]);
  const anterior = await descargar(p.token);
  assert.ok(anterior.cambios.some((c) => c.entidad === 'nota_venta' && c.id === op.entidad_id));
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE nota_venta SET vendedor_id=NULL WHERE id=$1', [op.entidad_id]),
  );
  assert.equal(
    (await descargar(p.token)).cambios.some((c) => c.entidad === 'nota_venta'),
    false,
  );
});
