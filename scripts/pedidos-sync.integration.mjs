import assert from 'node:assert/strict';
import { test } from 'node:test';
import { app, cliente, post, entrada as credencialesPrueba } from './auth-fixture.mjs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import { iniciar, padre, pedir, enEmpresa } from './crm-fixture.mjs';
import {
  crearId,
  pedidoCopiaSyncSchema,
  pedidoDetalleSchema,
  authAccesoRespuestaSchema,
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

const req = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
const { BitacoraService } = req('./dist/common/bitacora.service.js');
/** @param {Awaited<ReturnType<typeof iniciar>>} p */
async function retirarVentas(p) {
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor,motivo) SELECT empresa_id,id,'capacidad','ventas',0,'Ajuste sintético' FROM suscripcion WHERE empresa_id=$1",
      [p.cuenta.id],
    ),
  );
}

for (const rol of /** @type {const} */ (['contador', 'caja_almacen']))
  test('sync conserva la consulta autorizada sin habilitar captura: ' + rol, async () => {
    const p = await iniciar(rol, 'negocio'),
      c = await padre(p),
      id = crearId();
    await enEmpresa(p.cuenta.id, async () => {
      await cliente.query(
        "INSERT INTO pedido(id,empresa_id,cliente_id,folio,fecha_pedido,creado_por,subtotal,impuestos_total,total) VALUES($1,$2,$3,'PED-LECTURA','2026-10-23',$4,15.02,2.40,17.42)",
        [id, p.cuenta.id, c, p.cuenta.membresia_id],
      );
      await cliente.query(
        "INSERT INTO pedido_partida(empresa_id,pedido_id,orden,descripcion,unidad,cantidad,precio_unitario,precio_incluye_iva,descuento_pct,tasa_impuesto,importe,impuesto_monto,total_partida) VALUES($1,$2,0,'Servicio sintético','servicio',1.500,10.01,false,0,0.16,15.02,2.40,17.42)",
        [p.cuenta.id, id],
      );
    });
    const [r] = await push(p, [operacion(c)]);
    assert.ok(r);
    assert.equal(r.estado, 'rechazada');
    assert.equal(r.code, 'SIN_PERMISO');
    const lectura = await bootstrap(p);
    assert.equal(
      lectura.cambios.some((c) => c.entidad === 'pedido' && c.id === id),
      rol === 'contador',
    );
  });

test('pull conserva el vínculo a nota y las partidas históricas después de convertir', async () => {
  const p = await iniciar(),
    op = operacion(await padre(p));
  await push(p, [op]);
  assert.equal(
    (await pedir('POST', `pedidos/${op.entidad_id}/confirmar`, p.token, { version: 1 })).status,
    200,
  );
  const inicio = await bootstrap(p);
  const convertir = await pedir('POST', `pedidos/${op.entidad_id}/convertir-a-nota`, p.token, {
    version: 2,
    condicion_pago: 'contado',
  });
  assert.equal(convertir.status, 201, await convertir.clone().text());
  const nota = await convertir.json();
  const delta = await pull(p, inicio.cursor);
  const cambio = delta.cambios.find((c) => c.entidad === 'pedido' && c.id === op.entidad_id);
  assert.ok(cambio);
  const copia = pedidoCopiaSyncSchema.parse(cambio.datos);
  assert.equal(copia.nota_venta_id, nota.nota_venta.id);
  assert.equal(copia.partidas[0]?.precio_unitario, '10.01');
  assert.equal(copia.partidas[0]?.cantidad_surtida, '0.000');
  assert.equal(copia.total, '17.42');
  const repetida = await pedir('POST', `pedidos/${op.entidad_id}/convertir-a-nota`, p.token, {
    version: copia.version,
    condicion_pago: 'contado',
  });
  assert.equal(repetida.status, 409);
});
test('un alta pendiente pierde acceso al retirar ventas y no consume folio', async () => {
  const p = await iniciar();
  const op = operacion(await padre(p));
  await retirarVentas(p);
  const [r] = await push(p, [op]);
  assert.ok(r);
  assert.equal(r.estado, 'rechazada');
  assert.equal(r.code, 'CAPACIDAD_NO_DISPONIBLE');
  const filas = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT (SELECT count(*)::int FROM pedido) documentos,(SELECT ultimo_numero::int FROM serie_folio WHERE tipo_documento='pedido') ultimo",
    ),
  );
  assert.deepEqual(filas.rows, [{ documentos: 0, ultimo: 0 }]);
});
test('repetir una respuesta después de retirar ventas no devuelve su copia histórica', async () => {
  const p = await iniciar();
  const op = operacion(await padre(p));
  await push(p, [op]);
  await retirarVentas(p);
  const r = await pedir('POST', 'sync/push', p.token, { operaciones: [op] });
  assert.equal(r.status, 403);
  const cuerpo = await r.json();
  assert.equal(cuerpo.code, 'CAPACIDAD_NO_DISPONIBLE');
  assert.equal('resultados' in cuerpo, false);
});
test('repetir un alta con otro cliente actual no revela la copia del cliente anterior', async () => {
  const p = await iniciar();
  const op = operacion(await padre(p));
  await push(p, [op]);
  const c = await padre(p);
  const editar = { ...edicion(op, 1, 'Cliente actualizado.'), datos: { captura: captura(c) } };
  await push(p, [editar]);
  const r = await pedir('POST', 'sync/push', p.token, { operaciones: [op] });
  assert.equal(r.status, 403);
  assert.equal((await r.json()).code, 'SIN_PERMISO');
});
test('otra autoría no puede editar ni recuperar un alta anterior aunque el rol sea dueño', async () => {
  const p = await iniciar(),
    otra = await iniciar();
  const op = operacion(await padre(p));
  await push(p, [op]);
  const membresia = await enEmpresa(p.cuenta.id, async () => {
    const m = await cliente.query(
      "INSERT INTO membresia(empresa_id,usuario_id,rol_id,estado,desde) VALUES($1,$2,(SELECT id FROM rol WHERE empresa_id IS NULL AND clave='dueno'),'activa',now()) RETURNING id",
      [p.cuenta.id, otra.cuenta.usuario_id],
    );
    return m.rows[0].id;
  });
  const identidad = await cliente.query('SELECT correo FROM usuario WHERE id=$1', [
    otra.cuenta.usuario_id,
  ]);
  const login = await post(
    'login',
    { correo: identidad.rows[0].correo, password: credencialesPrueba().password },
    { 'X-Client': 'native' },
  );
  assert.equal(login.status, 200);
  const tokens = authAccesoRespuestaSchema.parse(await login.json());
  const cambio = await post(
    'cambiar-empresa',
    { membresia_id: membresia, refresh_token: tokens.refresh_token },
    { 'X-Client': 'native' },
  );
  assert.equal(cambio.status, 200);
  const ajena = {
    cuenta: { ...otra.cuenta, id: p.cuenta.id, membresia_id: membresia },
    token: authAccesoRespuestaSchema.parse(await cambio.json()).access_token,
  };
  const [r] = await push(ajena, [edicion(op, 1, 'Intento de otra autoría.')]);
  assert.ok(r);
  assert.equal(r.estado, 'rechazada');
  assert.equal(r.code, 'SIN_PERMISO');
  const repetida = await pedir('POST', 'sync/push', ajena.token, { operaciones: [op] });
  assert.equal(repetida.status, 403);
});

test('un UUID coincidente entre empresas conserva datos, folios y operaciones separados', async () => {
  const a = await iniciar(),
    b = await iniciar();
  const opA = operacion(await padre(a));
  const opB = { ...operacion(await padre(b)), entidad_id: opA.entidad_id };
  const [rA] = await push(a, [opA]),
    [rB] = await push(b, [opB]);
  assert.ok(rA && rB);
  assert.equal(rA.estado, 'ok');
  assert.equal(rB.estado, 'ok');
  const cA = pedidoCopiaSyncSchema.parse(rA.datos),
    cB = pedidoCopiaSyncSchema.parse(rB.datos);
  assert.equal(cA.empresa_id, a.cuenta.id);
  assert.equal(cB.empresa_id, b.cuenta.id);
  assert.notEqual(cA.cliente_id, cB.cliente_id);
  assert.equal(cA.folio, cB.folio);
});
test('veinte altas sync concurrentes no dejan saltos ni duplican partidas o folios', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const operaciones = Array.from({ length: 20 }, () => operacion(c));
  const respuestas = (await Promise.all(operaciones.map((op) => push(p, [op])))).flat();
  assert.ok(respuestas.every((r) => r.estado === 'ok'));
  const folios = respuestas
    .map((r) => {
      assert.notEqual(r.estado, 'rechazada');
      return pedidoCopiaSyncSchema.parse('datos' in r ? r.datos : null).folio;
    })
    .sort();
  assert.deepEqual(
    folios,
    Array.from({ length: 20 }, (_, i) => 'PED-' + String(i + 1).padStart(6, '0')),
  );
  const repetidas = (await Promise.all(operaciones.map((op) => push(p, [op])))).flat();
  assert.deepEqual(
    repetidas.map((r) => r.entidad_id).sort(),
    operaciones.map((op) => op.entidad_id).sort(),
  );
  const r = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT count(*)::int cantidad FROM pedido_partida'),
  );
  assert.equal(r.rows[0].cantidad, 20);
});

test('un error de auditoría revierte documentos, partidas, operación y folio del lote', async () => {
  const p = await iniciar();
  const op = operacion(await padre(p));
  const auditoria = app.get(BitacoraService);
  const original = auditoria.registrar;
  auditoria.registrar = () => {
    throw new Error('Fallo sintético privado.');
  };
  try {
    const r = await pedir('POST', 'sync/push', p.token, { operaciones: [op] });
    assert.equal(r.status, 500);
    assert.equal((await r.text()).includes('Fallo sintético privado'), false);
  } finally {
    auditoria.registrar = original;
  }
  const r = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT (SELECT count(*)::int FROM pedido) documentos,(SELECT count(*)::int FROM pedido_partida) partidas,(SELECT count(*)::int FROM operacion_sync) operaciones,(SELECT ultimo_numero::int FROM serie_folio WHERE tipo_documento='pedido') ultimo",
    ),
  );
  assert.deepEqual(r.rows, [{ documentos: 0, partidas: 0, operaciones: 0, ultimo: 0 }]);
  const [resultado] = await push(p, [op]);
  assert.ok(resultado);
  assert.equal(resultado.estado, 'ok');
  assert.equal(pedidoCopiaSyncSchema.parse(resultado.datos).folio, 'PED-000001');
});
test('totales, identidades internas y mutaciones sueltas se rechazan antes de guardar', async () => {
  const p = await iniciar();
  const op = operacion(await padre(p));
  const venenos = [
    { ...op, datos: { captura: { ...op.datos.captura, total: '0.01' } } },
    { ...op, datos: { captura: { ...op.datos.captura, empresa_id: p.cuenta.id } } },
    { ...op, tipo: 'pedido.confirmar' },
    { ...op, datos: { captura: { ...op.datos.captura, partidas: [] } } },
  ];
  for (const v of venenos) {
    const [r] = await push(p, [{ ...v, op_id: crearId() }]);
    assert.ok(r);
    assert.equal(r.estado, 'rechazada');
    assert.equal(r.code, 'VALIDACION');
  }
  const r = await enEmpresa(p.cuenta.id, () => cliente.query('SELECT count(*)::int FROM pedido'));
  assert.equal(r.rows[0].count, 0);
});
