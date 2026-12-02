import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { app, cliente } from './auth-fixture.mjs';
import { iniciar, padre, pedir, error, enEmpresa } from './crm-fixture.mjs';
import {
  calcularTotales,
  calcularPartida,
  crearId,
  cotizacionDetalleSchema,
  cotizacionesListaSchema,
} from '../packages/shared/dist/index.js';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
const req = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
const { BitacoraService } = req(
  path.join(RAIZ_REPOSITORIO, 'apps/api/dist/common/bitacora.service.js'),
);
/** @type {typeof import('../apps/api/src/clientes/cliente-relaciones.service.js')} */
const { ClienteRelacionesService } = req(
  path.join(RAIZ_REPOSITORIO, 'apps/api/dist/clientes/cliente-relaciones.service.js'),
);
const partida = (orden = 0) => ({
  orden,
  descripcion: 'Partida sintética',
  unidad: 'Pieza',
  cantidad: '1.500',
  precio_unitario: '0.03',
  precio_incluye_iva: false,
  descuento_pct: '0',
  tasa_impuesto: '0.16',
});
/** @param {string} cliente_id */
const entrada = (cliente_id) => ({
  cliente_id,
  fecha_emision: '2026-10-20',
  vigencia_hasta: '2026-10-30',
  partidas: [partida()],
});
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {unknown} datos */
async function crear(p, datos) {
  const r = await pedir('POST', 'cotizaciones', p.token, datos);
  assert.equal(r.status, 201, JSON.stringify(await r.clone().json()));
  return cotizacionDetalleSchema.parse(await r.json());
}
test('toma la moneda del negocio al crear y conserva los documentos anteriores al cambiarla', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const anterior = await crear(p, entrada(c));
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE empresa SET moneda='USD' WHERE id=$1", [p.cuenta.id]),
  );
  const nueva = await crear(p, entrada(c));
  assert.equal(nueva.cotizacion.moneda, 'USD');
  assert.equal(anterior.cotizacion.moneda, 'MXN');
  const actualizada = await pedir('PATCH', `cotizaciones/${anterior.cotizacion.id}`, p.token, {
    version: anterior.cotizacion.version,
    condiciones: 'Conservar el importe',
  });
  assert.equal(actualizada.status, 200);
  assert.equal(cotizacionDetalleSchema.parse(await actualizada.json()).cotizacion.moneda, 'MXN');
  await error(
    await pedir('POST', 'cotizaciones', p.token, { ...entrada(c), moneda: 'MXN' }),
    409,
    'ESTADO_INVALIDO',
  );
});
test('calcula IVA 16, 8, cero y exento por partida con centavos exactos y folio oficial', async () => {
  const p = await iniciar(),
    c = await padre(p);
  const partidas = [
    partida(),
    { ...partida(1), tasa_impuesto: '0.08', precio_unitario: '0.05', precio_incluye_iva: true },
    { ...partida(2), tasa_impuesto: '0', descuento_pct: '12.5000' },
    { ...partida(3), tasa_impuesto: '0', exento: true },
  ];
  const q = await crear(p, { ...entrada(c), partidas });
  assert.equal(q.cotizacion.folio, 'COT-000001');
  assert.equal(q.cotizacion.estado, 'borrador');
  const totales = calcularTotales(partidas);
  for (const campo of /** @type {const} */ ([
    'subtotal',
    'impuestos_total',
    'total',
    'descuento_total',
  ]))
    assert.equal(q.cotizacion[campo], totales[campo]);
  q.partidas.forEach((fila, i) => {
    const original = partidas[i];
    assert.ok(original);
    const esperado = calcularPartida(original);
    for (const campo of /** @type {const} */ (['importe', 'impuesto_monto', 'total_partida']))
      assert.equal(fila[campo], esperado[campo]);
  });
  assert.equal(q.partidas[3]?.exento, true);
  const r = await pedir('GET', `cotizaciones/${q.cotizacion.id}`, p.token);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await r.json(), q);
  const lista = cotizacionesListaSchema.parse(
    await (await pedir('GET', 'cotizaciones?limit=1&estado=borrador', p.token)).json(),
  );
  assert.equal(lista.datos.length, 1);
  assert.equal(lista.datos[0]?.total, q.cotizacion.total);
});
test('borrador editable por versión, sustituye partidas sin alterar el folio y conserva sus bajas', async () => {
  const p = await iniciar(),
    c = await padre(p),
    q = await crear(p, entrada(c));
  const r = await pedir('PATCH', `cotizaciones/${q.cotizacion.id}`, p.token, {
    version: 1,
    partidas: [{ ...partida(), cantidad: '2', precio_unitario: '10.00' }],
    condiciones: 'Entrega acordada',
  });
  assert.equal(r.status, 200);
  const f = cotizacionDetalleSchema.parse(await r.json());
  assert.equal(f.cotizacion.version, 2);
  assert.equal(f.cotizacion.folio, q.cotizacion.folio);
  assert.equal(f.cotizacion.total, '23.20');
  assert.notEqual(f.partidas[0]?.id, q.partidas[0]?.id);
  await error(
    await pedir('PATCH', `cotizaciones/${q.cotizacion.id}`, p.token, {
      version: 1,
      condiciones: 'Obsoleta',
    }),
    409,
    'VERSION_CONFLICT',
  );
  const filas = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      'SELECT eliminado_en FROM cotizacion_partida WHERE empresa_id=$1 AND cotizacion_id=$2',
      [p.cuenta.id, q.cotizacion.id],
    ),
  );
  assert.equal(filas.rowCount, 2);
  assert.equal(filas.rows.filter((f) => f.eliminado_en).length, 1);
});
test('dos empresas no pueden consultar, editar ni vincular clientes o documentos ajenos', async () => {
  const a = await iniciar(),
    b = await iniciar(),
    ca = await padre(a),
    cb = await padre(b),
    q = await crear(a, entrada(ca));
  await error(await pedir('GET', `cotizaciones/${q.cotizacion.id}`, b.token), 404, 'NO_ENCONTRADO');
  await error(
    await pedir('PATCH', `cotizaciones/${q.cotizacion.id}`, b.token, {
      version: 1,
      condiciones: 'Ajena',
    }),
    404,
    'NO_ENCONTRADO',
  );
  await error(await pedir('POST', 'cotizaciones', b.token, entrada(ca)), 404, 'NO_ENCONTRADO');
  await error(
    await pedir('PATCH', `cotizaciones/${q.cotizacion.id}`, a.token, {
      version: 1,
      cliente_id: cb,
    }),
    404,
    'NO_ENCONTRADO',
  );
  await error(await pedir('GET', `cotizaciones?cliente_id=${ca}`, b.token), 404, 'NO_ENCONTRADO');
  const l = cotizacionesListaSchema.parse(
    await (await pedir('GET', 'cotizaciones', b.token)).json(),
  );
  assert.deepEqual(l.datos, []);
});
test('Gratis bloquea ventas y una suscripción vencida conserva consulta sin escritura', async () => {
  const gratis = await iniciar('dueno', 'gratis'),
    cg = await padre(gratis);
  await error(await pedir('GET', 'cotizaciones', gratis.token), 403, 'CAPACIDAD_NO_DISPONIBLE');
  await error(
    await pedir('POST', 'cotizaciones', gratis.token, entrada(cg)),
    403,
    'CAPACIDAD_NO_DISPONIBLE',
  );
  const p = await iniciar(),
    c = await padre(p),
    q = await crear(p, entrada(c));
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  assert.equal((await pedir('GET', `cotizaciones/${q.cotizacion.id}`, p.token)).status, 200);
  await error(await pedir('POST', 'cotizaciones', p.token, entrada(c)), 403, 'SIN_PERMISO');
  await error(
    await pedir('PATCH', `cotizaciones/${q.cotizacion.id}`, p.token, {
      version: 1,
      condiciones: 'No guardar',
    }),
    403,
    'SIN_PERMISO',
  );
});
test('vendedor conserva alcance propio de cliente y de documento', async () => {
  const p = await iniciar('vendedor'),
    propio = await padre(p),
    ajeno = await padre(p, false);
  await error(await pedir('POST', 'cotizaciones', p.token, entrada(ajeno)), 404, 'NO_ENCONTRADO');
  const q = await crear(p, entrada(propio));
  await error(
    await pedir('POST', 'cotizaciones', p.token, { ...entrada(propio), vendedor_id: null }),
    403,
    'SIN_PERMISO',
  );
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO cotizacion(empresa_id,folio,cliente_id,fecha_emision) VALUES($1,'COT-AJENA',$2,'2026-10-20')",
      [p.cuenta.id, propio],
    ),
  );
  const l = cotizacionesListaSchema.parse(
    await (await pedir('GET', 'cotizaciones', p.token)).json(),
  );
  assert.deepEqual(
    l.datos.map((f) => f.id),
    [q.cotizacion.id],
  );
});
test('Contador solo consulta y Caja no accede a cotizaciones', async () => {
  for (const rol of /** @type {const} */ (['contador', 'caja_almacen'])) {
    const p = await iniciar(rol, 'negocio'),
      c = await padre(p);
    const q = await enEmpresa(p.cuenta.id, () =>
      cliente.query(
        "INSERT INTO cotizacion(empresa_id,folio,cliente_id,fecha_emision) VALUES($1,'COT-LECTURA',$2,'2026-10-20') RETURNING id",
        [p.cuenta.id, c],
      ),
    );
    assert.equal(
      (await pedir('GET', `cotizaciones/${q.rows[0].id}`, p.token)).status,
      rol === 'contador' ? 200 : 403,
    );
    await error(await pedir('POST', 'cotizaciones', p.token, entrada(c)), 403, 'SIN_PERMISO');
    await error(
      await pedir('PATCH', `cotizaciones/${q.rows[0].id}`, p.token, {
        version: 1,
        condiciones: 'Cambio',
      }),
      403,
      'SIN_PERMISO',
    );
  }
});
test('snapshots de producto e impuesto se validan y permanecen al cambiar el catálogo', async () => {
  const p = await iniciar(),
    c = await padre(p);
  const catalogo = await enEmpresa(p.cuenta.id, async () => {
    const u = (await cliente.query('SELECT id,abreviatura FROM unidad_medida LIMIT 1')).rows[0];
    const i = (
      await cliente.query("SELECT id FROM impuesto WHERE empresa_id IS NULL AND clave='iva_16'")
    ).rows[0];
    const producto = (
      await cliente.query(
        "INSERT INTO producto(empresa_id,tipo,nombre,unidad_id,impuesto_id,precio_venta,precio_incluye_iva,controla_inventario) VALUES($1,'producto','Nombre histórico',$2,$3,9.99,false,true) RETURNING id",
        [p.cuenta.id, u.id, i.id],
      )
    ).rows[0];
    return { u, i, producto };
  });
  const q = await crear(p, {
    ...entrada(c),
    partidas: [
      {
        ...partida(),
        producto_id: catalogo.producto.id,
        impuesto_id: catalogo.i.id,
        unidad: 'Anterior',
        descripcion: 'Anterior',
      },
    ],
  });
  assert.equal(q.partidas[0]?.descripcion, 'Nombre histórico');
  assert.equal(q.partidas[0]?.unidad, catalogo.u.abreviatura);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "UPDATE producto SET nombre='Nombre nuevo',precio_venta=100 WHERE empresa_id=$1 AND id=$2",
      [p.cuenta.id, catalogo.producto.id],
    ),
  );
  const r = await pedir('GET', `cotizaciones/${q.cotizacion.id}`, p.token);
  assert.deepEqual(await r.json(), q);
  await error(
    await pedir('POST', 'cotizaciones', p.token, {
      ...entrada(c),
      partidas: [{ ...partida(), impuesto_id: catalogo.i.id, tasa_impuesto: '0.08' }],
    }),
    400,
    'VALIDACION',
  );
  await error(
    await pedir('POST', 'cotizaciones', p.token, {
      ...entrada(c),
      partidas: [{ ...partida(), producto_id: crearId() }],
    }),
    404,
    'NO_ENCONTRADO',
  );
  for (const [clave, tasa, exento] of /** @type {const} */ ([
    ['iva_8', '0.08', false],
    ['exento', null, true],
  ])) {
    const impuesto = await enEmpresa(p.cuenta.id, () =>
      cliente.query(
        "INSERT INTO impuesto(empresa_id,clave,nombre,tipo,tasa) VALUES($1,$2,$2,'IVA',$3) RETURNING id",
        [p.cuenta.id, clave, tasa],
      ),
    );
    const propia = await crear(p, {
      ...entrada(c),
      partidas: [
        { ...partida(), impuesto_id: impuesto.rows[0].id, tasa_impuesto: tasa ?? '0', exento },
      ],
    });
    assert.equal(propia.partidas[0]?.exento, exento);
    assert.equal(propia.cotizacion.total, '0.05');
  }
});
test('campos internos, orden repetido e importes inválidos no consumen folios', async () => {
  const p = await iniciar(),
    c = await padre(p);
  for (const campos of [
    { estado: 'enviada' },
    { empresa_id: p.cuenta.id },
    { total: '1.00' },
    { id: crearId() },
    { partidas: [partida(), partida()] },
    { partidas: [{ ...partida(), precio_unitario: '-0.01' }] },
  ])
    await error(
      await pedir('POST', 'cotizaciones', p.token, { ...entrada(c), ...campos }),
      400,
      'VALIDACION',
    );
  const q = await crear(p, entrada(c));
  assert.equal(q.cotizacion.folio, 'COT-000001');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "UPDATE cotizacion SET estado='enviada',enviada_en=now() WHERE empresa_id=$1 AND id=$2",
      [p.cuenta.id, q.cotizacion.id],
    ),
  );
  await error(
    await pedir('PATCH', `cotizaciones/${q.cotizacion.id}`, p.token, {
      version: 2,
      condiciones: 'No cambiar',
    }),
    409,
    'ESTADO_INVALIDO',
  );
});
test('veinte altas HTTP concurrentes conservan folios consecutivos sin duplicados', async () => {
  const p = await iniciar(),
    c = await padre(p);
  const respuestas = await Promise.all(
    Array.from({ length: 20 }, () => pedir('POST', 'cotizaciones', p.token, entrada(c))),
  );
  const folios = [];
  for (const r of respuestas) {
    assert.equal(r.status, 201, JSON.stringify(await r.clone().json()));
    folios.push(cotizacionDetalleSchema.parse(await r.json()).cotizacion.folio);
  }
  assert.deepEqual(
    folios.sort(),
    Array.from({ length: 20 }, (_, i) => `COT-${String(i + 1).padStart(6, '0')}`),
  );
});
test('dos ediciones con la misma versión guardan una sola y un autor distinto no edita', async () => {
  const p = await iniciar(),
    c = await padre(p),
    q = await crear(p, entrada(c));
  const r = await Promise.all(
    ['Una', 'Otra'].map((condiciones) =>
      pedir('PATCH', `cotizaciones/${q.cotizacion.id}`, p.token, { version: 1, condiciones }),
    ),
  );
  assert.deepEqual(r.map((f) => f.status).sort(), [200, 409]);
  const otra = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO cotizacion(empresa_id,folio,cliente_id,fecha_emision) VALUES($1,'COT-SIN-AUTOR',$2,'2026-10-20') RETURNING id",
      [p.cuenta.id, c],
    ),
  );
  await error(
    await pedir('PATCH', `cotizaciones/${otra.rows[0].id}`, p.token, {
      version: 1,
      condiciones: 'Cambio',
    }),
    403,
    'SIN_PERMISO',
  );
});
test('un fallo de auditoría revierte documento, partidas y folio', async () => {
  const p = await iniciar(),
    c = await padre(p),
    bitacora = app.get(BitacoraService),
    original = bitacora.registrar;
  bitacora.registrar = () => {
    throw new Error('Fallo sintético de auditoría.');
  };
  try {
    assert.equal((await pedir('POST', 'cotizaciones', p.token, entrada(c))).status, 500);
  } finally {
    bitacora.registrar = original;
  }
  const filas = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT (SELECT count(*) FROM cotizacion WHERE empresa_id=$1) documentos,(SELECT count(*) FROM cotizacion_partida WHERE empresa_id=$1) partidas,(SELECT ultimo_numero::text FROM serie_folio WHERE empresa_id=$1 AND tipo_documento='cotizacion') numero",
      [p.cuenta.id],
    ),
  );
  assert.deepEqual(filas.rows, [{ documentos: '0', partidas: '0', numero: '0' }]);
});
test('si cambia el cliente mientras se abre el detalle, devuelve conflicto sin mezclar lecturas', async () => {
  const p = await iniciar(),
    a = await padre(p),
    b = await padre(p),
    q = await crear(p, entrada(a));
  const relaciones = app.get(ClienteRelacionesService),
    original = relaciones.autorizarConsulta;
  /** @type {()=>void} */ let avisar = () => {};
  /** @type {()=>void} */ let continuar = () => {};
  /** @type {Promise<void>} */ const inicio = new Promise((resolve) => {
    avisar = () => resolve();
  });
  /** @type {Promise<void>} */ const paso = new Promise((resolve) => {
    continuar = () => resolve();
  });
  let esperando = false;
  relaciones.autorizarConsulta = async (id) => {
    await original.call(relaciones, id);
    esperando = true;
    avisar();
    await paso;
  };
  const solicitud = pedir('GET', `cotizaciones/${q.cotizacion.id}`, p.token);
  const reloj = setTimeout(avisar, 5000);
  try {
    await inicio;
    assert.ok(esperando);
    await enEmpresa(p.cuenta.id, () =>
      cliente.query('UPDATE cotizacion SET cliente_id=$2 WHERE empresa_id=$1 AND id=$3', [
        p.cuenta.id,
        b,
        q.cotizacion.id,
      ]),
    );
    continuar();
    await error(await solicitud, 409, 'VERSION_CONFLICT');
  } finally {
    clearTimeout(reloj);
    continuar();
    relaciones.autorizarConsulta = original;
    await solicitud.catch(() => {});
  }
});

/** @type {typeof import('../apps/api/src/common/tenant-context.js')} */
const { TenantContext } = req('./dist/common/tenant-context.js');
/** @type {typeof import('../apps/api/src/cotizaciones/cotizaciones.service.js')} */
const { CotizacionesService } = req('./dist/cotizaciones/cotizaciones.service.js');
test('el servicio conserva el UUID local con folio oficial y la ruta REST no acepta identidad elegida', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const id = crearId();
  const identidad = {
    empresa_id: p.cuenta.id,
    usuario_id: p.cuenta.usuario_id,
    membresia_id: p.cuenta.membresia_id,
    rol: 'dueno',
  };
  const servicio = app.get(CotizacionesService),
    tenant = app.get(TenantContext);
  const d = await tenant.ejecutar(identidad, () =>
    servicio.crear(entrada(c), { ip_truncada: null, request_id: null }, id, true),
  );
  assert.equal(d.cotizacion.id, id);
  assert.equal(d.cotizacion.folio, 'COT-000001');
  assert.equal(d.cotizacion.folio_local, 'Borrador local');
  assert.equal(d.partidas[0]?.cotizacion_id, id);
  assert.equal(d.partidas[0]?.empresa_id, p.cuenta.id);
  await error(
    await pedir('POST', 'cotizaciones', p.token, { ...entrada(c), id: crearId() }),
    400,
    'VALIDACION',
  );
  await assert.rejects(
    tenant.ejecutar(identidad, () =>
      servicio.crear(entrada(c), { ip_truncada: null, request_id: null }, 'invalida', true),
    ),
  );
  const normal = await crear(p, entrada(c));
  assert.equal(normal.cotizacion.folio, 'COT-000002');
  assert.equal(normal.cotizacion.folio_local, null);
});
