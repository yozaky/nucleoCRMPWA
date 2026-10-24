import assert from 'node:assert/strict';
import { test } from 'node:test';
import { app, cliente, origen, post, entrada as credencialesPrueba } from './auth-fixture.mjs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import { iniciar, padre, pedir, enEmpresa, descargar } from './crm-fixture.mjs';
import {
  crearId,
  notaVentaCopiaSyncSchema,
  syncPushRespuestaSchema,
  authAccesoRespuestaSchema,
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

const req = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
const { BitacoraService } = req('./dist/common/bitacora.service.js');
const { NotasVentaService } = req('./dist/notas-venta/notas-venta.service.js');

test('descargar y emitir la misma nota no convierten dos lecturas de cliente en bloqueos circulares', async () => {
  const p = await iniciar(),
    op = operacion(await padre(p));
  await push(p, [op]);
  const servicio = app.get(NotasVentaService),
    original = servicio.autorizarCliente;
  let llegadas = 0,
    liberar = () => {};
  const ambas = new Promise((resolve) => {
    liberar = () => resolve(undefined);
  });
  const plazo = setTimeout(liberar, 5000);
  /** @param {string} id */
  servicio.autorizarCliente = async function (id) {
    const resultado = await original.call(this, id);
    if (id === op.datos.captura.cliente_id && ++llegadas <= 2) {
      if (llegadas === 2) liberar();
      await ambas;
    }
    return resultado;
  };
  try {
    const [descarga] = await Promise.all([descargar(p.token), emitirSync(p, op)]);
    assert.equal(llegadas, 2);
    assert.ok(descarga.cambios.some((c) => c.entidad === 'nota_venta' && c.id === op.entidad_id));
    const r = await pedir('GET', `notas-venta/${op.entidad_id}`, p.token);
    assert.equal(r.status, 200);
    assert.equal((await r.json()).nota_venta.estado, 'emitida');
  } finally {
    clearTimeout(plazo);
    liberar();
    servicio.autorizarCliente = original;
  }
});
/** @param {Awaited<ReturnType<typeof iniciar>>} p */
async function retirarVentas(p) {
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor,motivo) SELECT empresa_id,id,'capacidad','ventas',0,'Ajuste sintético' FROM suscripcion WHERE empresa_id=$1",
      [p.cuenta.id],
    ),
  );
}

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
      "SELECT (SELECT count(*)::int FROM nota_venta) documentos,(SELECT ultimo_numero::int FROM serie_folio WHERE tipo_documento='nota_venta') ultimo",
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
  const cA = notaVentaCopiaSyncSchema.parse(rA.datos),
    cB = notaVentaCopiaSyncSchema.parse(rB.datos);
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
      return notaVentaCopiaSyncSchema.parse('datos' in r ? r.datos : null).folio;
    })
    .sort();
  assert.deepEqual(
    folios,
    Array.from({ length: 20 }, (_, i) => 'NV-' + String(i + 1).padStart(6, '0')),
  );
  const repetidas = (await Promise.all(operaciones.map((op) => push(p, [op])))).flat();
  assert.deepEqual(
    repetidas.map((r) => r.entidad_id).sort(),
    operaciones.map((op) => op.entidad_id).sort(),
  );
  const r = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT count(*)::int cantidad FROM nota_venta_partida'),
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
      "SELECT (SELECT count(*)::int FROM nota_venta) documentos,(SELECT count(*)::int FROM nota_venta_partida) partidas,(SELECT count(*)::int FROM operacion_sync) operaciones,(SELECT ultimo_numero::int FROM serie_folio WHERE tipo_documento='nota_venta') ultimo",
    ),
  );
  assert.deepEqual(r.rows, [{ documentos: 0, partidas: 0, operaciones: 0, ultimo: 0 }]);
  const [resultado] = await push(p, [op]);
  assert.ok(resultado);
  assert.equal(resultado.estado, 'ok');
  assert.equal(notaVentaCopiaSyncSchema.parse(resultado.datos).folio, 'NV-000001');
});
test('totales, identidades internas y mutaciones sueltas se rechazan antes de guardar', async () => {
  const p = await iniciar();
  const op = operacion(await padre(p));
  const venenos = [
    { ...op, datos: { captura: { ...op.datos.captura, total: '0.01' } } },
    { ...op, datos: { captura: { ...op.datos.captura, empresa_id: p.cuenta.id } } },
    { ...op, tipo: 'nota_venta.emitir' },
    { ...op, datos: { captura: { ...op.datos.captura, partidas: [] } } },
  ];
  for (const v of venenos) {
    const [r] = await push(p, [{ ...v, op_id: crearId() }]);
    assert.ok(r);
    assert.equal(r.estado, 'rechazada');
    assert.equal(r.code, 'VALIDACION');
  }
  const r = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT count(*)::int FROM nota_venta'),
  );
  assert.equal(r.rows[0].count, 0);
});

test('contador conserva lectura y el plan de solo consulta impide nuevas capturas sync', async () => {
  const contador = await iniciar('contador', 'negocio');
  const [r] = await push(contador, [operacion(await padre(contador))]);
  assert.ok(r && r.estado === 'rechazada');
  assert.equal(r.code, 'SIN_PERMISO');
  const p = await iniciar(),
    op = operacion(await padre(p));
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  const [sinEscritura] = await push(p, [op]);
  assert.ok(sinEscritura && sinEscritura.estado === 'rechazada');
  assert.equal(sinEscritura.code, 'SIN_PERMISO');
  const filas = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT count(*)::int FROM nota_venta'),
  );
  assert.equal(filas.rows[0].count, 0);
});
