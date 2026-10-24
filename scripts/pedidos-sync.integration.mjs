import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cliente } from './auth-fixture.mjs';
import { iniciar, padre, pedir, enEmpresa } from './crm-fixture.mjs';
import {
  crearId,
  pedidoCopiaSyncSchema,
  pedidoDetalleSchema,
  syncPushRespuestaSchema,
} from '../packages/shared/dist/index.js';

/** @param {string} cliente_id */
function captura(cliente_id) {
  return {
    cliente_id,
    fecha_pedido: '2026-10-21',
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
    entidad: 'pedido',
    entidad_id: crearId(),
    tipo: 'pedido.crear',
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
test('alta sync conserva UUID, asigna folio oficial y repite la respuesta sin duplicar partidas', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const op = operacion(c);
  const [resultado] = await push(p, [op]);
  assert.ok(resultado);
  assert.equal(resultado.estado, 'ok');
  const copia = pedidoCopiaSyncSchema.parse(resultado.datos);
  assert.equal(copia.id, op.entidad_id);
  assert.equal(copia.folio, 'PED-000001');
  assert.equal(copia.folio_local, 'Borrador local');
  assert.equal(copia.total, '17.42');
  assert.equal(copia.partidas.length, 1);
  assert.deepEqual(await push(p, [op]), [resultado]);
  const r = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT (SELECT count(*)::int FROM pedido) documentos,(SELECT count(*)::int FROM pedido_partida) partidas,(SELECT count(*)::int FROM operacion_sync WHERE entidad_tipo='pedido') operaciones",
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
    tipo: 'pedido.actualizar',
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
  const d = pedidoCopiaSyncSchema.parse(r.datos);
  assert.equal(d.version, 2);
  assert.equal(d.id, op.entidad_id);
  assert.equal(d.folio, 'PED-000001');
  assert.equal(d.notas, 'Entrega editada sin conexión.');
  assert.equal(d.total, '34.82');
  assert.deepEqual(await push(p, [editar]), [r]);
  const filas = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT eliminado_en FROM pedido_partida WHERE pedido_id=$1', [op.entidad_id]),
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
  const copia = pedidoCopiaSyncSchema.parse(conflicto.datos);
  assert.equal(copia.version, 2);
  assert.ok(['Propuesta A.', 'Propuesta B.'].includes(copia.notas ?? ''));
  assert.deepEqual(await push(p, [conflicto.op_id === a.op_id ? a : b]), [conflicto]);
});
test('sync no edita un documento confirmado aunque se conozca su versión actual', async () => {
  const p = await iniciar();
  const op = operacion(await padre(p));
  await push(p, [op]);
  const enviar = await pedir('POST', 'pedidos/' + op.entidad_id + '/confirmar', p.token, {
    version: 1,
  });
  assert.equal(enviar.status, 200);
  const [r] = await push(p, [edicion(op, 2, 'Intento sintético.')]);
  assert.ok(r);
  assert.equal(r.estado, 'rechazada');
  assert.equal(r.code, 'ESTADO_INVALIDO');
  const [conflicto] = await push(p, [edicion(op, 1, 'Captura anterior.')]);
  assert.ok(conflicto);
  assert.equal(conflicto.estado, 'conflicto');
  assert.equal(pedidoCopiaSyncSchema.parse(conflicto.datos).estado, 'confirmado');
});
/** @param {Awaited<ReturnType<typeof iniciar>>} p */
async function bootstrap(p) {
  const cambios = [];
  let cursor = null;
  let checkpoint = null;
  let entidades = [];
  for (let pagina = 0; pagina < 100; pagina++) {
    const r = await pedir(
      'GET',
      'sync/bootstrap?limit=2' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''),
      p.token,
    );
    assert.equal(r.status, 200, await r.clone().text());
    const datos = await r.json();
    cambios.push(...datos.cambios);
    entidades = datos.entidades;
    cursor = datos.siguiente_cursor;
    if (!cursor) {
      checkpoint = datos.cursor;
      break;
    }
  }
  assert.ok(checkpoint);
  return { cambios, cursor: checkpoint, entidades };
}

for (const rol of /** @type {const} */ (['contador', 'caja_almacen']))
  test('bootstrap anuncia pedidos solo con acceso de consulta: ' + rol, async () => {
    const p = await iniciar(rol, 'negocio');
    const pagina = await bootstrap(p);
    assert.equal(pagina.entidades.includes('pedido'), rol === 'contador');
  });

test('bootstrap de vendedor no conserva un pedido fuera de su alcance actual', async () => {
  const p = await iniciar('vendedor'),
    op = operacion(await padre(p));
  await push(p, [op]);
  const anterior = await bootstrap(p);
  assert.ok(anterior.cambios.some((c) => c.entidad === 'pedido' && c.id === op.entidad_id));
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE pedido SET vendedor_id=NULL WHERE id=$1', [op.entidad_id]),
  );
  const actual = await bootstrap(p);
  assert.equal(
    actual.cambios.some((c) => c.entidad === 'pedido'),
    false,
  );
});
test('bootstrap pagina cabecera y partidas juntas con nombre autorizado y ventana histórica', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const abiertas = [];
  for (let i = 0; i < 3; i++) {
    const op = operacion(c);
    await push(p, [op]);
    abiertas.push(op.entidad_id);
  }
  const antigua = operacion(c);
  antigua.datos.captura.fecha_pedido = '2025-01-01';
  await push(p, [antigua]);
  const cancelar = await pedir('POST', 'pedidos/' + antigua.entidad_id + '/cancelar', p.token, {
    version: 1,
    motivo: 'Cancelación sintética',
  });
  assert.equal(cancelar.status, 200);
  const pagina = await bootstrap(p);
  assert.ok(pagina.entidades.includes('pedido'));
  const cambios = pagina.cambios.filter((c) => c.entidad === 'pedido');
  assert.equal(cambios.length, 3);
  assert.deepEqual(cambios.map((c) => c.id).sort(), abiertas.sort());
  for (const cambio of cambios) {
    const copia = pedidoCopiaSyncSchema.parse(cambio.datos);
    assert.equal(copia.partidas.length, 1);
    assert.equal(copia.cliente_nombre, 'Cliente sintético CRM');
  }
});
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {string} inicio */
async function pull(p, inicio) {
  let cursor = inicio;
  const cambios = [];
  for (let pagina = 0; pagina < 100; pagina++) {
    const r = await pedir('GET', 'sync/pull?limit=2&cursor=' + encodeURIComponent(cursor), p.token);
    assert.equal(r.status, 200, await r.clone().text());
    const datos = await r.json();
    cambios.push(...datos.cambios);
    if (!datos.siguiente_cursor) return { cambios, cursor: datos.cursor };
    cursor = datos.siguiente_cursor;
  }
  assert.fail('La descarga debe terminar dentro del límite de prueba.');
}

test('pull entrega el surtido y la cabecera de una misma revisión sin cambiar precios', async () => {
  const p = await iniciar(),
    op = operacion(await padre(p));
  await push(p, [op]);
  const inicio = await bootstrap(p);
  const confirmar = await pedir('POST', `pedidos/${op.entidad_id}/confirmar`, p.token, {
    version: 1,
  });
  assert.equal(confirmar.status, 200);
  const detalle = pedidoDetalleSchema.parse(await confirmar.json());
  const partida = detalle.partidas[0];
  assert.ok(partida);
  const surtir = await pedir('POST', `pedidos/${op.entidad_id}/surtir`, p.token, {
    version: 2,
    partidas: [{ pedido_partida_id: partida.id, cantidad: '0.125' }],
  });
  assert.equal(surtir.status, 200);
  const delta = await pull(p, inicio.cursor);
  const cambio = delta.cambios.find((c) => c.entidad === 'pedido' && c.id === op.entidad_id);
  assert.ok(cambio);
  const copia = pedidoCopiaSyncSchema.parse(cambio.datos);
  assert.equal(copia.estado, 'parcial');
  assert.equal(copia.version, 3);
  assert.equal(copia.partidas[0]?.cantidad_surtida, '0.125');
  assert.equal(copia.partidas[0]?.precio_unitario, '10.01');
  assert.equal(copia.total, '17.42');
});
test('pull reemplaza la copia completa y bloqueos del cliente producen solo una retirada', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const op = operacion(c);
  await push(p, [op]);
  const inicio = await bootstrap(p);
  await push(p, [edicion(op, 1, 'Condiciones desde otro dispositivo.')]);
  const delta = await pull(p, inicio.cursor);
  const cambio = delta.cambios.find((c) => c.entidad === 'pedido' && c.id === op.entidad_id);
  assert.ok(cambio);
  assert.equal(pedidoCopiaSyncSchema.parse(cambio.datos).version, 2);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE cliente SET bloqueado_en=now() WHERE id=$1', [c]),
  );
  const retirada = await pull(p, delta.cursor);
  const borrada = retirada.cambios.find((c) => c.entidad === 'pedido' && c.id === op.entidad_id);
  assert.ok(borrada);
  assert.equal(borrada.accion, 'delete');
  assert.equal(borrada.datos, null);
});
test('reasignar el pedido invalida el cursor del vendedor sin exponer la copia ajena', async () => {
  const p = await iniciar('vendedor');
  const op = operacion(await padre(p));
  await push(p, [op]);
  const inicio = await bootstrap(p);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE pedido SET vendedor_id=NULL WHERE id=$1', [op.entidad_id]),
  );
  const r = await pedir('GET', 'sync/pull?cursor=' + encodeURIComponent(inicio.cursor), p.token);
  assert.equal(r.status, 409);
  assert.equal((await r.json()).code, 'ESTADO_INVALIDO');
  const nueva = await bootstrap(p);
  assert.equal(
    nueva.cambios.some((c) => c.entidad === 'pedido'),
    false,
  );
});
test('una edición ordinaria no invalida el cursor y la revisión de alcance nunca se exporta', async () => {
  const p = await iniciar('vendedor');
  const op = operacion(await padre(p));
  await push(p, [op]);
  const inicio = await bootstrap(p);
  await push(p, [edicion(op, 1, 'Edición sin reasignar.')]);
  const delta = await pull(p, inicio.cursor);
  const cambio = delta.cambios.find((c) => c.entidad === 'pedido' && c.id === op.entidad_id);
  assert.ok(cambio);
  assert.equal(Object.hasOwn(cambio.datos, 'revision_alcance'), false);
  const filas = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT revision_alcance FROM pedido WHERE id=$1', [op.entidad_id]),
  );
  assert.equal(filas.rows[0].revision_alcance, 1);
});
