import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { app, cliente, cuentaVerificada, empresaDelCorreo, origen, post } from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import {
  authAccesoRespuestaSchema,
  crearId,
  empresaSuscripcionRespuestaSchema,
  productoRespuestaSchema,
} from '../packages/shared/dist/index.js';

const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/node_modules/@nestjs/swagger/dist/index.js')} */
const { SwaggerModule, DocumentBuilder } = requireApi('@nestjs/swagger');
const { cleanupOpenApiDoc } = requireApi('nestjs-zod');
/** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
const { BitacoraService } = requireApi('./dist/common/bitacora.service.js');
/** @type {typeof import('../apps/api/src/common/tenant-context.js')} */
const { TenantContext } = requireApi('./dist/common/tenant-context.js');
/** @type {typeof import('../apps/api/src/inventario/inventario.service.js')} */
const { InventarioService } = requireApi('./dist/inventario/inventario.service.js');

/** @template T @param {string} empresa @param {() => Promise<T>} accion @returns {Promise<T>} */
async function enEmpresa(empresa, accion) {
  await cliente.query('BEGIN');
  try {
    await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [empresa]);
    const resultado = await accion();
    await cliente.query('COMMIT');
    return resultado;
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  }
}

/** @param {'dueno'|'vendedor'|'caja_almacen'|'contador'} rol */
async function iniciar(rol = 'dueno') {
  const datos = await cuentaVerificada();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  await enEmpresa(cuenta.id, async () => {
    if (rol === 'contador')
      await cliente.query(
        "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='negocio') WHERE empresa_id=$1",
        [cuenta.id],
      );
    await cliente.query(
      `UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave=$2) WHERE id=$1`,
      [cuenta.membresia_id, rol],
    );
  });
  const respuesta = await post(
    'login',
    { correo: datos.correo, password: datos.password },
    { 'X-Client': 'native' },
  );
  assert.equal(respuesta.status, 200);
  return { cuenta, tokens: authAccesoRespuestaSchema.parse(await respuesta.json()) };
}

/** @param {'GET'|'POST'|'PATCH'|'DELETE'} metodo @param {string} ruta @param {string} token @param {unknown} datos @param {Record<string,string>} cabeceras */
function peticion(metodo, ruta = 'productos', token = '', datos = undefined, cabeceras = {}) {
  return fetch(`${origen.replace(/\/auth$/, '')}/${ruta}`, {
    method: metodo,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(datos === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...cabeceras,
    },
    ...(datos === undefined ? {} : { body: JSON.stringify(datos) }),
  });
}

/** @param {Response} respuesta @param {number} estado @param {string} codigo */
async function error(respuesta, estado, codigo) {
  assert.equal(respuesta.status, estado);
  const cuerpo = await respuesta.json();
  assert.equal(cuerpo.code, codigo);
  return cuerpo;
}

async function referencias() {
  const unidades = await cliente.query('SELECT id::text FROM unidad_medida ORDER BY id LIMIT 2');
  const impuestos = await cliente.query(
    "SELECT id::text FROM impuesto WHERE empresa_id IS NULL AND clave='iva_16'",
  );
  assert.equal(unidades.rows.length, 2);
  assert.equal(impuestos.rows.length, 1);
  return {
    unidad_id: String(unidades.rows[0].id),
    otra_unidad_id: String(unidades.rows[1].id),
    impuesto_id: String(impuestos.rows[0].id),
  };
}

/** @param {Record<string,unknown>} cambios */
async function entrada(cambios = {}) {
  const { unidad_id, impuesto_id } = await referencias();
  return {
    tipo: 'producto',
    nombre: 'Producto sintético',
    unidad_id,
    impuesto_id,
    precio_venta: '1234.50',
    precio_incluye_iva: true,
    controla_inventario: true,
    activo: true,
    ...cambios,
  };
}

/** @param {string} token @param {Record<string,unknown>} cambios */
async function crear(token, cambios = {}) {
  const respuesta = await peticion('POST', 'productos', token, await entrada(cambios));
  assert.equal(respuesta.status, 201);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  return productoRespuestaSchema.parse(await respuesta.json());
}

/** @param {string} token @param {string} id */
async function detalle(token, id) {
  const respuesta = await peticion('GET', `productos/${id}`, token);
  assert.equal(respuesta.status, 200);
  return productoRespuestaSchema.parse(await respuesta.json());
}

/** @param {string} token @param {string} id @param {Record<string,unknown>} cambios */
async function editar(token, id, cambios) {
  const respuesta = await peticion('PATCH', `productos/${id}`, token, cambios);
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  return productoRespuestaSchema.parse(await respuesta.json());
}

/** @param {string} token */
async function suscripcion(token) {
  const respuesta = await peticion('GET', 'empresa/suscripcion', token);
  assert.equal(respuesta.status, 200);
  return empresaSuscripcionRespuestaSchema.parse(await respuesta.json());
}

/** @param {Awaited<ReturnType<typeof iniciar>>} usuario @param {number} cantidad @param {boolean} activo */
async function sembrar(usuario, cantidad = 1, activo = true) {
  const ref = await referencias();
  const filas = await enEmpresa(usuario.cuenta.id, () =>
    cliente.query(
      `INSERT INTO producto(empresa_id,nombre,tipo,unidad_id,impuesto_id,precio_venta,
      precio_incluye_iva,controla_inventario,activo,costo)
    SELECT $1,'Producto sintético '||n,'producto',$3,$4,'1234.50',true,true,$5,'78.90'
    FROM generate_series(1,$2::integer) n RETURNING id::text`,
      [usuario.cuenta.id, cantidad, ref.unidad_id, ref.impuesto_id, activo],
    ),
  );
  return filas.rows.map((fila) => String(fila.id));
}

/** @param {string} empresa @param {boolean} retirada */
async function categoria(empresa, retirada = false) {
  const filas = await enEmpresa(empresa, () =>
    cliente.query(
      `INSERT INTO categoria_producto(empresa_id,nombre,eliminado_en)
    VALUES($1,'Categoría sintética',CASE WHEN $2::boolean THEN now() ELSE NULL END) RETURNING id::text`,
      [empresa, retirada],
    ),
  );
  return String(filas.rows[0].id);
}

/** @param {string} empresa @param {boolean} retirado */
async function impuesto(empresa, retirado = false) {
  const filas = await enEmpresa(empresa, () =>
    cliente.query(
      `INSERT INTO impuesto(empresa_id,clave,nombre,tipo,tasa,eliminado_en)
    VALUES($1,'iva_16','Impuesto sintético','IVA','0.16',CASE WHEN $2::boolean THEN now() ELSE NULL END)
    RETURNING id::text`,
      [empresa, retirado],
    ),
  );
  return String(filas.rows[0].id);
}

/** @param {Awaited<ReturnType<typeof iniciar>>} usuario */
function identidad(usuario) {
  return {
    empresa_id: usuario.cuenta.id,
    usuario_id: usuario.cuenta.usuario_id,
    membresia_id: usuario.cuenta.membresia_id,
    rol: /** @type {const} */ ('dueno'),
  };
}

/** @param {Awaited<ReturnType<typeof iniciar>>} usuario @param {string} producto_id @param {string} cantidad @param {string|undefined} almacen_id @param {string|null} revierte_a */
async function mover(usuario, producto_id, cantidad, almacen_id = undefined, revierte_a = null) {
  if (!almacen_id) {
    const filas = await enEmpresa(usuario.cuenta.id, () =>
      cliente.query(
        'SELECT id::text FROM almacen WHERE empresa_id=$1 AND es_principal AND eliminado_en IS NULL',
        [usuario.cuenta.id],
      ),
    );
    almacen_id = String(filas.rows[0].id);
  }
  return app.get(TenantContext).ejecutar(identidad(usuario), () =>
    app.get(InventarioService).registrarMovimiento({
      producto_id,
      almacen_id,
      cantidad,
      tipo: 'ajuste',
      revierte_a,
      clave_idempotencia: `producto:${crearId()}`,
      ocurrio_en: '2026-10-18T12:00:00Z',
    }),
  );
}

function senal() {
  /** @type {() => void} */
  let activar = () => {};
  const promesa = new Promise((resolver) => {
    activar = () => resolver(undefined);
  });
  return { promesa, activar };
}

/** @param {Promise<unknown>} promesa */
async function esperar(promesa) {
  /** @type {NodeJS.Timeout|undefined} */
  let temporizador;
  try {
    await Promise.race([
      promesa,
      new Promise((_, rechazar) => {
        temporizador = setTimeout(
          () => rechazar(new Error('No se alcanzó la barrera sintética de concurrencia.')),
          4000,
        );
      }),
    ]);
  } finally {
    clearTimeout(temporizador);
  }
}

/** @param {'advisory'|'transactionid'} clase @param {()=>boolean} terminada */
async function esperarBloqueo(clase, terminada) {
  for (let intento = 0; intento < 200; intento++) {
    assert.ok(!terminada(), 'La retirada terminó antes de liberar la asignación en curso.');
    const filas = await cliente.query(
      `SELECT EXISTS(SELECT 1 FROM pg_locks l JOIN pg_stat_activity a USING(pid)
      WHERE NOT l.granted AND l.locktype=$1 AND a.usename=current_user
        AND a.datname=current_database() AND l.pid<>pg_backend_pid()) AS esperando`,
      [clase],
    );
    if (filas.rows[0]?.esperando) return;
    await new Promise((resolver) => setTimeout(resolver, 10));
  }
  throw new Error('La retirada no esperó el bloqueo transaccional de la referencia.');
}

test('CRUD normaliza decimales, conserva autoría y retira sin eliminar la evidencia', async () => {
  const { tokens, cuenta } = await iniciar();
  const producto = await crear(tokens.access_token, {
    nombre: '  Producto de José  ',
    costo: '78.9',
    stock_minimo: '2.125',
  });
  assert.equal(producto.nombre, 'Producto de José');
  assert.equal(producto.precio_venta, '1234.50');
  assert.equal(producto.costo, '78.90');
  assert.equal(producto.stock_minimo, '2.125');
  assert.equal(producto.version, 1);
  assert.equal(producto.creado_por, cuenta.membresia_id);
  assert.equal(producto.actualizado_por, cuenta.membresia_id);
  for (const campo of /** @type {const} */ ([
    'sku',
    'codigo_barras',
    'descripcion',
    'categoria_id',
    'clave_prod_serv_sat',
    'imagen_archivo_id',
  ]))
    assert.equal(producto[campo], null);
  const editado = await editar(tokens.access_token, producto.id, {
    version: 1,
    nombre: 'Producto actualizado',
    costo: null,
    precio_venta: '0.01',
  });
  assert.equal(editado.version, 2);
  assert.equal(editado.costo, null);
  assert.equal(editado.precio_venta, '0.01');
  const baja = await peticion('DELETE', `productos/${producto.id}`, tokens.access_token, {
    version: 2,
  });
  assert.equal(baja.status, 200);
  const retirado = productoRespuestaSchema.parse(await baja.json());
  assert.equal(retirado.activo, false);
  assert.equal(retirado.version, 3);
  assert.ok(retirado.eliminado_en);
  for (const metodo of /** @type {const} */ (['GET', 'PATCH', 'DELETE']))
    await error(
      await peticion(
        metodo,
        `productos/${producto.id}`,
        tokens.access_token,
        metodo === 'GET'
          ? undefined
          : { version: 3, ...(metodo === 'PATCH' ? { nombre: 'Retirado' } : {}) },
      ),
      404,
      'NO_ENCONTRADO',
    );
  const evidencia = await enEmpresa(cuenta.id, () =>
    cliente.query(
      'SELECT activo,version,eliminado_en IS NOT NULL AS retirado FROM producto WHERE id=$1',
      [producto.id],
    ),
  );
  assert.deepEqual(evidencia.rows, [{ activo: false, version: 3, retirado: true }]);
});

for (const rol of /** @type {const} */ (['dueno', 'vendedor', 'caja_almacen', 'contador']))
  test(`el rol ${rol} solo muta productos con inventario.mover y recibe costos según su permiso`, async () => {
    const usuario = await iniciar(rol);
    const token = usuario.tokens.access_token;
    const [existente] = await sembrar(usuario);
    assert.ok(existente);
    const permitido = rol === 'dueno' || rol === 'caja_almacen';
    const alta = await peticion('POST', 'productos', token, await entrada());
    const cambio = await peticion('PATCH', `productos/${existente}`, token, {
      version: 1,
      nombre: 'Cambio por rol',
    });
    const baja = await peticion('DELETE', `productos/${existente}`, token, {
      version: permitido ? 2 : 1,
    });
    if (permitido) {
      assert.equal(alta.status, 201);
      assert.equal(cambio.status, 200);
      assert.equal(baja.status, 200);
      for (const respuesta of [alta, cambio, baja]) {
        const producto = productoRespuestaSchema.parse(await respuesta.json());
        assert.equal(Object.hasOwn(producto, 'costo'), rol === 'dueno');
      }
    } else for (const respuesta of [alta, cambio, baja]) await error(respuesta, 403, 'SIN_PERMISO');
  });

test('caja rechaza costo explícito incluso nulo y omitirlo conserva el dato sin revelarlo', async () => {
  const usuario = await iniciar('caja_almacen');
  const token = usuario.tokens.access_token;
  const [id] = await sembrar(usuario);
  assert.ok(id);
  for (const costo of [null, '0', '78.90']) {
    await error(
      await peticion('POST', 'productos', token, await entrada({ costo })),
      403,
      'SIN_PERMISO',
    );
    await error(
      await peticion('PATCH', `productos/${id}`, token, { version: 1, costo }),
      403,
      'SIN_PERMISO',
    );
  }
  const actualizado = await editar(token, id, { version: 1, nombre: 'Cambio sin tocar costo' });
  assert.ok(!Object.hasOwn(actualizado, 'costo'));
  assert.ok(!Object.hasOwn(await crear(token), 'costo'));
  const datos = await enEmpresa(usuario.cuenta.id, () =>
    cliente.query('SELECT costo::text FROM producto WHERE id=$1', [id]),
  );
  assert.equal(datos.rows[0]?.costo, '78.90');
});

test('SKU y código de barras repetidos no crean una unicidad ajena al modelo', async () => {
  const { tokens } = await iniciar();
  const campos = { sku: 'SKU-REPETIDO', codigo_barras: '7500000000000' };
  const primero = await crear(tokens.access_token, campos);
  const segundo = await crear(tokens.access_token, campos);
  assert.notEqual(primero.id, segundo.id);
  assert.equal(
    (await editar(tokens.access_token, segundo.id, { version: 1, ...campos })).version,
    2,
  );
});

test('las relaciones admiten unidad global, impuesto global o propio y categoría vigente propia', async () => {
  const usuario = await iniciar();
  const categoria_id = await categoria(usuario.cuenta.id);
  const impuesto_id = await impuesto(usuario.cuenta.id);
  const global = await crear(usuario.tokens.access_token);
  const propio = await crear(usuario.tokens.access_token, { categoria_id, impuesto_id });
  assert.equal(propio.categoria_id, categoria_id);
  assert.equal(propio.impuesto_id, impuesto_id);
  const actualizado = await editar(usuario.tokens.access_token, global.id, {
    version: 1,
    categoria_id,
    impuesto_id,
  });
  assert.equal(actualizado.impuesto_id, impuesto_id);
  assert.equal(
    (await editar(usuario.tokens.access_token, global.id, { version: 2, categoria_id: null }))
      .categoria_id,
    null,
  );
});

test('referencias ajenas, retiradas o inexistentes devuelven 404 sin guardar cambios', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const ajena = await categoria(b.cuenta.id);
  const retirada = await categoria(a.cuenta.id, true);
  const impuestoAjeno = await impuesto(b.cuenta.id);
  const impuestoRetirado = await impuesto(a.cuenta.id, true);
  const producto = await crear(a.tokens.access_token);
  for (const cambios of [
    { categoria_id: ajena },
    { categoria_id: retirada },
    { impuesto_id: impuestoAjeno },
    { impuesto_id: impuestoRetirado },
    { unidad_id: crearId() },
    { categoria_id: crearId() },
    { impuesto_id: crearId() },
  ]) {
    await error(
      await peticion('POST', 'productos', a.tokens.access_token, await entrada(cambios)),
      404,
      'NO_ENCONTRADO',
    );
    await error(
      await peticion('PATCH', `productos/${producto.id}`, a.tokens.access_token, {
        version: 1,
        ...cambios,
      }),
      404,
      'NO_ENCONTRADO',
    );
  }
  assert.deepEqual(await detalle(a.tokens.access_token, producto.id), producto);
});

test('PATCH valida la combinación final y convierte producto a servicio solo al retirar el control de inventario', async () => {
  const { tokens } = await iniciar();
  const producto = await crear(tokens.access_token);
  await error(
    await peticion('PATCH', `productos/${producto.id}`, tokens.access_token, {
      version: 1,
      tipo: 'servicio',
    }),
    400,
    'VALIDACION',
  );
  const servicio = await editar(tokens.access_token, producto.id, {
    version: 1,
    tipo: 'servicio',
    controla_inventario: false,
  });
  assert.equal(servicio.tipo, 'servicio');
  assert.equal(servicio.controla_inventario, false);
  await error(
    await peticion('PATCH', `productos/${producto.id}`, tokens.access_token, {
      version: 2,
      controla_inventario: true,
    }),
    400,
    'VALIDACION',
  );
  assert.equal((await detalle(tokens.access_token, producto.id)).version, 2);
});

test('las mutaciones estrictas rechazan campos de servidor, decimales inválidos, PATCH vacío e imágenes anticipadas', async () => {
  const usuario = await iniciar();
  const token = usuario.tokens.access_token;
  const producto = await crear(token);
  for (const cambios of [
    { empresa_id: usuario.cuenta.id },
    { id: producto.id },
    { version: 1 },
    { eliminado_en: null },
    { creado_por: usuario.cuenta.membresia_id },
    { nombre: ' ' },
    { precio_venta: 1.5 },
    { precio_venta: '-0.01' },
    { costo: '0.001' },
    { stock_minimo: '-1' },
    { tipo: 'servicio', controla_inventario: true },
    { imagen_archivo_id: crearId() },
  ])
    await error(
      await peticion('POST', 'productos', token, await entrada(cambios)),
      400,
      'VALIDACION',
    );
  for (const cambios of [
    { version: 1 },
    { nombre: 'Sin versión' },
    { version: 0, nombre: 'Cero' },
    { version: '1', nombre: 'Versión textual' },
    { version: 1, empresa_id: usuario.cuenta.id },
    { version: 1, costo: '-0.01' },
    { version: 1, imagen_archivo_id: crearId() },
  ])
    await error(
      await peticion('PATCH', `productos/${producto.id}`, token, cambios),
      400,
      'VALIDACION',
    );
  for (const datos of [
    undefined,
    {},
    { version: 0 },
    { version: '1' },
    { version: 1, nombre: 'Sobrante' },
  ])
    await error(
      await peticion('DELETE', `productos/${producto.id}`, token, datos),
      400,
      'VALIDACION',
    );
  assert.equal(
    (await editar(token, producto.id, { version: 1, imagen_archivo_id: null })).imagen_archivo_id,
    null,
  );
});

test('las mutaciones aíslan empresas aunque se falsifiquen cabeceras y no aceptan empresa en el cuerpo', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const ajeno = await crear(b.tokens.access_token);
  const cabeceras = { 'X-Empresa': b.cuenta.id, 'X-Empresa-Id': b.cuenta.id };
  const alta = await peticion(
    'POST',
    'productos',
    a.tokens.access_token,
    await entrada(),
    cabeceras,
  );
  assert.equal(alta.status, 201);
  assert.equal(productoRespuestaSchema.parse(await alta.json()).empresa_id, a.cuenta.id);
  for (const metodo of /** @type {const} */ (['PATCH', 'DELETE']))
    await error(
      await peticion(
        metodo,
        `productos/${ajeno.id}`,
        a.tokens.access_token,
        { version: 1, ...(metodo === 'PATCH' ? { nombre: 'Cambio ajeno' } : {}) },
        cabeceras,
      ),
      404,
      'NO_ENCONTRADO',
    );
  assert.deepEqual(await detalle(b.tokens.access_token, ajeno.id), ajeno);
});

test('sesión y permisos vigentes protegen cada escritura sin confiar en el rol del JWT', async () => {
  const usuario = await iniciar();
  const token = usuario.tokens.access_token;
  const producto = await crear(token);
  const datos = await entrada();
  for (const [
    metodo,
    ruta,
    cuerpo,
  ] of /** @type {Array<['POST'|'PATCH'|'DELETE',string,unknown]>} */ ([
    ['POST', 'productos', datos],
    ['PATCH', `productos/${producto.id}`, { version: 1, nombre: 'Cambio' }],
    ['DELETE', `productos/${producto.id}`, { version: 1 }],
  ]))
    assert.equal((await peticion(metodo, ruta, '', cuerpo)).status, 401);
  await enEmpresa(usuario.cuenta.id, async () => {
    const filas = await cliente.query(
      `INSERT INTO rol(empresa_id,clave,nombre,es_sistema)
      VALUES($1,'dueno','Rol sintético sin permisos',false) RETURNING id`,
      [usuario.cuenta.id],
    );
    await cliente.query('UPDATE membresia SET rol_id=$2 WHERE id=$1', [
      usuario.cuenta.membresia_id,
      filas.rows[0].id,
    ]);
  });
  try {
    for (const [
      metodo,
      ruta,
      cuerpo,
    ] of /** @type {Array<['POST'|'PATCH'|'DELETE',string,unknown]>} */ ([
      ['POST', 'productos', datos],
      ['PATCH', `productos/${producto.id}`, { version: 1, nombre: 'Cambio' }],
      ['DELETE', `productos/${producto.id}`, { version: 1 }],
    ]))
      await error(await peticion(metodo, ruta, token, cuerpo), 403, 'SIN_PERMISO');
  } finally {
    await enEmpresa(usuario.cuenta.id, async () => {
      await cliente.query(
        "UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave='dueno') WHERE id=$1",
        [usuario.cuenta.membresia_id],
      );
      await cliente.query('DELETE FROM rol WHERE empresa_id=$1', [usuario.cuenta.id]);
    });
  }
  assert.deepEqual(await detalle(token, producto.id), producto);
  assert.equal(
    (
      await post(
        'logout',
        { refresh_token: usuario.tokens.refresh_token },
        { 'X-Client': 'native' },
      )
    ).status,
    200,
  );
  assert.equal((await peticion('POST', 'productos', token, datos)).status, 401);
});

test('sin módulos o con suscripción vencida o cancelada se bloquea cada mutación', async () => {
  const usuario = await iniciar();
  const token = usuario.tokens.access_token;
  const producto = await crear(token);
  const datos = await entrada();
  await enEmpresa(usuario.cuenta.id, () =>
    cliente.query(
      `INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor)
    SELECT empresa_id,id,'capacidad','crm',0 FROM suscripcion WHERE empresa_id=$1`,
      [usuario.cuenta.id],
    ),
  );
  for (const estado of ['sin_modulos', 'vencida', 'cancelada']) {
    if (estado !== 'sin_modulos')
      await enEmpresa(usuario.cuenta.id, async () => {
        await cliente.query(
          "UPDATE suscripcion_ajuste SET valor=1 WHERE empresa_id=$1 AND clave='crm'",
          [usuario.cuenta.id],
        );
        await cliente.query('UPDATE suscripcion SET estado=$2 WHERE empresa_id=$1', [
          usuario.cuenta.id,
          estado,
        ]);
      });
    for (const [
      metodo,
      ruta,
      cuerpo,
    ] of /** @type {Array<['POST'|'PATCH'|'DELETE',string,unknown]>} */ ([
      ['POST', 'productos', datos],
      ['PATCH', `productos/${producto.id}`, { version: 1, nombre: 'Cambio' }],
      ['DELETE', `productos/${producto.id}`, { version: 1 }],
    ])) {
      const respuesta = await peticion(metodo, ruta, token, cuerpo);
      assert.equal(respuesta.status, 403);
      if (estado === 'sin_modulos')
        assert.equal((await respuesta.json()).code, 'CAPACIDAD_NO_DISPONIBLE');
    }
  }
});

test('dos PATCH de una versión confirman uno solo y DELETE obsoleto no retira al ganador', async () => {
  const { tokens } = await iniciar();
  const producto = await crear(tokens.access_token);
  const respuestas = await Promise.all(
    ['Primera propuesta', 'Segunda propuesta'].map((nombre) =>
      peticion('PATCH', `productos/${producto.id}`, tokens.access_token, { version: 1, nombre }),
    ),
  );
  assert.deepEqual(respuestas.map((r) => r.status).sort(), [200, 409]);
  const ganadora = respuestas.find((r) => r.status === 200);
  const rechazada = respuestas.find((r) => r.status === 409);
  assert.ok(ganadora && rechazada);
  const confirmada = productoRespuestaSchema.parse(await ganadora.json());
  await error(rechazada, 409, 'VERSION_CONFLICT');
  await error(
    await peticion('DELETE', `productos/${producto.id}`, tokens.access_token, { version: 1 }),
    409,
    'VERSION_CONFLICT',
  );
  assert.deepEqual(await detalle(tokens.access_token, producto.id), confirmada);
});

test('stock positivo, negativo y neto cero entre almacenes impide desactivar, quitar control, cambiar unidad o retirar', async () => {
  const usuario = await iniciar();
  const token = usuario.tokens.access_token;
  const producto = await crear(token);
  const { otra_unidad_id } = await referencias();
  const segundo = await enEmpresa(usuario.cuenta.id, () =>
    cliente.query(
      "INSERT INTO almacen(empresa_id,nombre) VALUES($1,'Almacén sintético secundario') RETURNING id::text",
      [usuario.cuenta.id],
    ),
  );
  const otroAlmacen = String(segundo.rows[0].id);
  await mover(usuario, producto.id, '1.125');
  for (const etapa of ['positivo', 'neto_cero', 'negativo']) {
    if (etapa === 'neto_cero') await mover(usuario, producto.id, '-1.125', otroAlmacen);
    if (etapa === 'negativo') await mover(usuario, producto.id, '-2.250');
    for (const cambios of [
      { activo: false },
      { controla_inventario: false },
      { unidad_id: otra_unidad_id },
    ])
      await error(
        await peticion('PATCH', `productos/${producto.id}`, token, { version: 1, ...cambios }),
        409,
        'ESTADO_INVALIDO',
      );
    await error(
      await peticion('DELETE', `productos/${producto.id}`, token, { version: 1 }),
      409,
      'ESTADO_INVALIDO',
    );
  }
  const editado = await editar(token, producto.id, {
    version: 1,
    nombre: 'Nombre permitido con saldo',
    costo: '80.25',
  });
  assert.equal(editado.version, 2);
  const evidencia = await enEmpresa(usuario.cuenta.id, () =>
    cliente.query(
      'SELECT cantidad::text FROM movimiento_inventario WHERE producto_id=$1 ORDER BY id',
      [producto.id],
    ),
  );
  assert.deepEqual(
    evidencia.rows.map((f) => f.cantidad),
    ['1.125', '-1.125', '-2.250'],
  );
});

test('saldo cero permite cambiar actividad y control, pero el historial protege la unidad y conserva el libro', async () => {
  const usuario = await iniciar();
  const token = usuario.tokens.access_token;
  const producto = await crear(token);
  await mover(usuario, producto.id, '1.125');
  await mover(usuario, producto.id, '-1.125');
  const { otra_unidad_id } = await referencias();
  await error(
    await peticion('PATCH', `productos/${producto.id}`, token, {
      version: 1,
      unidad_id: otra_unidad_id,
    }),
    409,
    'ESTADO_INVALIDO',
  );
  const sinHistorial = await crear(token);
  assert.equal(
    (await editar(token, sinHistorial.id, { version: 1, unidad_id: otra_unidad_id })).unidad_id,
    otra_unidad_id,
  );
  const editado = await editar(token, producto.id, {
    version: 1,
    activo: false,
    controla_inventario: false,
  });
  assert.equal(editado.activo, false);
  assert.equal(editado.controla_inventario, false);
  assert.equal(editado.unidad_id, producto.unidad_id);
  assert.equal(
    (await peticion('DELETE', `productos/${producto.id}`, token, { version: 2 })).status,
    200,
  );
  const evidencia = await enEmpresa(usuario.cuenta.id, async () => ({
    movimientos: (
      await cliente.query(
        'SELECT cantidad::text FROM movimiento_inventario WHERE producto_id=$1 ORDER BY id',
        [producto.id],
      )
    ).rows,
    existencias: (
      await cliente.query('SELECT cantidad::text FROM existencia WHERE producto_id=$1', [
        producto.id,
      ])
    ).rows,
  }));
  assert.deepEqual(
    evidencia.movimientos.map((f) => f.cantidad),
    ['1.125', '-1.125'],
  );
  assert.deepEqual(evidencia.existencias, [{ cantidad: '0.000' }]);
});

test('una reversa concurrente con DELETE se coordina y no deja saldo en el producto retirado', async () => {
  const usuario = await iniciar();
  const token = usuario.tokens.access_token;
  const producto = await crear(token);
  const original = await mover(usuario, producto.id, '1');
  const [baja] = await Promise.all([
    peticion('DELETE', `productos/${producto.id}`, token, { version: 1 }),
    mover(usuario, producto.id, '-1', original.almacen_id, original.id),
  ]);
  assert.ok([200, 409].includes(baja.status));
  if (baja.status === 409) {
    await error(baja, 409, 'ESTADO_INVALIDO');
    assert.equal(
      (await peticion('DELETE', `productos/${producto.id}`, token, { version: 1 })).status,
      200,
    );
  }
  const filas = await enEmpresa(usuario.cuenta.id, () =>
    cliente.query('SELECT cantidad::text FROM existencia WHERE producto_id=$1', [producto.id]),
  );
  assert.deepEqual(filas.rows, [{ cantidad: '0.000' }]);
});

test('Gratis limita a treinta productos reales: inactivos cuentan, retirados liberan cupo y el contador cacheado no manda', async () => {
  const usuario = await iniciar();
  const token = usuario.tokens.access_token;
  const ids = await sembrar(usuario, 30, false);
  await enEmpresa(usuario.cuenta.id, () =>
    cliente.query(
      "UPDATE uso_empresa SET valor=999 WHERE empresa_id=$1 AND limite_clave='productos' AND periodo='total'",
      [usuario.cuenta.id],
    ),
  );
  const antes = await suscripcion(token);
  assert.equal(antes.plan.clave, 'gratis');
  assert.deepEqual(antes.limites.productos, { usado: '30', maximo: 30 });
  const rechazo = await error(
    await peticion('POST', 'productos', token, await entrada()),
    403,
    'LIMITE_DEL_PLAN',
  );
  assert.equal(rechazo.limite, 'productos');
  assert.equal(rechazo.usado, 30);
  assert.equal(rechazo.maximo, 30);
  assert.ok(ids[0]);
  assert.equal(
    (await peticion('DELETE', `productos/${ids[0]}`, token, { version: 1 })).status,
    200,
  );
  assert.equal((await suscripcion(token)).limites.productos.usado, '29');
  await crear(token);
  assert.equal((await suscripcion(token)).limites.productos.usado, '30');
});

test('dos altas simultáneas disputan el último lugar y solo una consume el cupo', async () => {
  const usuario = await iniciar();
  const token = usuario.tokens.access_token;
  await sembrar(usuario, 29);
  const datos = await entrada();
  const respuestas = await Promise.all([
    peticion('POST', 'productos', token, { ...datos, nombre: 'Último lugar A' }),
    peticion('POST', 'productos', token, { ...datos, nombre: 'Último lugar B' }),
  ]);
  assert.deepEqual(respuestas.map((r) => r.status).sort(), [201, 403]);
  const rechazo = respuestas.find((r) => r.status === 403);
  assert.ok(rechazo);
  await error(rechazo, 403, 'LIMITE_DEL_PLAN');
  assert.equal((await suscripcion(token)).limites.productos.usado, '30');
});

test('ajustar el cupo a cero o ilimitado se aplica sin JWT nuevo y bajar el plan conserva los productos', async () => {
  const usuario = await iniciar();
  const token = usuario.tokens.access_token;
  await enEmpresa(usuario.cuenta.id, () =>
    cliente.query(
      `INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor)
    SELECT empresa_id,id,'limite','productos',0 FROM suscripcion WHERE empresa_id=$1`,
      [usuario.cuenta.id],
    ),
  );
  await error(await peticion('POST', 'productos', token, await entrada()), 403, 'LIMITE_DEL_PLAN');
  await enEmpresa(usuario.cuenta.id, () =>
    cliente.query(
      "UPDATE suscripcion_ajuste SET valor=NULL WHERE empresa_id=$1 AND clave='productos'",
      [usuario.cuenta.id],
    ),
  );
  await sembrar(usuario, 31);
  const producto = await crear(token);
  assert.deepEqual((await suscripcion(token)).limites.productos, { usado: '32', maximo: null });
  await enEmpresa(usuario.cuenta.id, () =>
    cliente.query(
      "UPDATE suscripcion_ajuste SET valor=1 WHERE empresa_id=$1 AND clave='productos'",
      [usuario.cuenta.id],
    ),
  );
  await error(await peticion('POST', 'productos', token, await entrada()), 403, 'LIMITE_DEL_PLAN');
  assert.equal(
    (await editar(token, producto.id, { version: 1, nombre: 'Se conserva al bajar el plan' }))
      .version,
    2,
  );
  assert.equal((await suscripcion(token)).limites.productos.usado, '32');
});

test('la auditoría identifica el CRUD sin copiar costos y fallar revierte alta, edición y retirada', async () => {
  const usuario = await iniciar();
  const token = usuario.tokens.access_token;
  const nombre = 'Nombre sintético reservado del producto';
  const alta = await peticion(
    'POST',
    'productos',
    token,
    await entrada({ nombre, costo: '78.90' }),
  );
  assert.equal(alta.status, 201);
  const producto = productoRespuestaSchema.parse(await alta.json());
  const cambio = await peticion('PATCH', `productos/${producto.id}`, token, {
    version: 1,
    nombre: 'Nombre sintético actualizado',
    costo: '80.25',
  });
  assert.equal(cambio.status, 200);
  const actualizado = productoRespuestaSchema.parse(await cambio.json());
  await error(
    await peticion('PATCH', `productos/${producto.id}`, token, {
      version: 1,
      nombre: 'Cambio obsoleto',
    }),
    409,
    'VERSION_CONFLICT',
  );
  const bitacora = app.get(BitacoraService);
  const registrar = bitacora.registrar;
  /** @type {typeof registrar} */
  const provocarFalla = (...argumentos) => {
    if (argumentos[0].entidad_tipo === 'producto')
      throw new Error('Falla sintética al auditar el producto.');
    return registrar.apply(bitacora, argumentos);
  };
  bitacora.registrar = provocarFalla;
  try {
    for (const [
      metodo,
      ruta,
      datos,
    ] of /** @type {Array<['POST'|'PATCH'|'DELETE',string,unknown]>} */ ([
      ['POST', 'productos', await entrada({ nombre: 'Alta que no se confirma' })],
      ['PATCH', `productos/${producto.id}`, { version: 2, nombre: 'Cambio que no se confirma' }],
      ['DELETE', `productos/${producto.id}`, { version: 2 }],
    ])) {
      assert.equal((await peticion(metodo, ruta, token, datos)).status, 500);
      assert.deepEqual(await detalle(token, producto.id), actualizado);
      assert.equal((await suscripcion(token)).limites.productos.usado, '1');
    }
  } finally {
    bitacora.registrar = registrar;
  }
  const baja = await peticion('DELETE', `productos/${producto.id}`, token, { version: 2 });
  assert.equal(baja.status, 200);
  assert.equal((await suscripcion(token)).limites.productos.usado, '0');
  const eventos = await enEmpresa(usuario.cuenta.id, () =>
    cliente.query(
      `SELECT accion,entidad_id,usuario_id,creado_por,cambios,ip_truncada,request_id
    FROM bitacora_auditoria WHERE empresa_id=$1 AND entidad_tipo='producto' ORDER BY id`,
      [usuario.cuenta.id],
    ),
  );
  assert.deepEqual(
    eventos.rows.map((f) => f.accion),
    ['crear', 'actualizar', 'eliminar'],
  );
  const respuestas = [alta, cambio, baja];
  for (const [indice, evento] of eventos.rows.entries()) {
    assert.equal(evento.entidad_id, producto.id);
    assert.equal(evento.usuario_id, usuario.cuenta.usuario_id);
    assert.equal(evento.creado_por, usuario.cuenta.membresia_id);
    assert.equal(evento.cambios, null);
    assert.equal(evento.ip_truncada, '127.0.0.0/24');
    assert.equal(evento.request_id, respuestas[indice]?.headers.get('x-request-id'));
  }
  const serializados = JSON.stringify(eventos.rows);
  for (const texto of [
    nombre,
    'nombre',
    'costo',
    '78.90',
    '80.25',
    'precio_venta',
    'Alta que no se confirma',
  ])
    assert.ok(!serializados.includes(texto));
});

for (const referencia of /** @type {const} */ (['categoria', 'impuesto']))
  test(`asignar ${referencia} mantiene su bloqueo hasta confirmar y la retirada concurrente detecta el producto`, async () => {
    const usuario = await iniciar();
    const token = usuario.tokens.access_token;
    const id =
      referencia === 'categoria'
        ? await categoria(usuario.cuenta.id)
        : await impuesto(usuario.cuenta.id);
    const datos = await entrada({ [`${referencia}_id`]: id });
    const bitacora = app.get(BitacoraService);
    const registrar = bitacora.registrar;
    const alcanzada = senal();
    const liberacion = senal();
    let capturada = false;
    /** @param {Parameters<typeof registrar>} argumentos */
    async function conBarrera(...argumentos) {
      const [evento] = argumentos;
      if (!capturada && evento.entidad_tipo === 'producto' && evento.accion === 'crear') {
        capturada = true;
        alcanzada.activar();
        await liberacion.promesa;
      }
      return registrar.apply(bitacora, argumentos);
    }
    Object.defineProperty(bitacora, 'registrar', {
      value: conBarrera,
      configurable: true,
      writable: true,
    });
    const alta = peticion('POST', 'productos', token, datos);
    /** @type {Promise<Response>|undefined} */
    let baja;
    let terminada = false;
    try {
      await esperar(alcanzada.promesa);
      baja = peticion(
        'DELETE',
        `${referencia === 'categoria' ? 'categorias' : 'impuestos'}/${id}`,
        token,
        { version: 1 },
      ).then((respuesta) => {
        terminada = true;
        return respuesta;
      });
      await esperarBloqueo(
        referencia === 'categoria' ? 'advisory' : 'transactionid',
        () => terminada,
      );
      liberacion.activar();
      const [creada, retirada] = await Promise.all([alta, baja]);
      assert.equal(creada.status, 201);
      const producto = productoRespuestaSchema.parse(await creada.json());
      const campo = referencia === 'categoria' ? 'categoria_id' : 'impuesto_id';
      assert.equal(producto[campo], id);
      await error(retirada, 409, 'ESTADO_INVALIDO');
      assert.equal((await detalle(token, producto.id)).id, producto.id);
    } finally {
      liberacion.activar();
      Object.defineProperty(bitacora, 'registrar', {
        value: registrar,
        configurable: true,
        writable: true,
      });
      await Promise.allSettled(baja ? [alta, baja] : [alta]);
    }
  });

test('OpenAPI documenta mutaciones autenticadas, versiones y costo opcional en las respuestas', () => {
  /** @type {ReturnType<typeof SwaggerModule.createDocument>} */
  const documento = cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build()),
  );
  for (const [ruta, metodo, estado] of /** @type {const} */ ([
    ['/api/v1/productos', 'post', '201'],
    ['/api/v1/productos/{id}', 'patch', '200'],
    ['/api/v1/productos/{id}', 'delete', '200'],
  ])) {
    const operacion = documento.paths[ruta]?.[metodo];
    assert.ok(operacion);
    assert.ok(operacion.security?.some((s) => Object.hasOwn(s, 'bearer')));
    const cuerpo = operacion.requestBody;
    assert.ok(cuerpo && 'content' in cuerpo);
    const referencia = cuerpo.content['application/json']?.schema;
    assert.ok(referencia && '$ref' in referencia);
    const nombreEntrada = referencia.$ref.split('/').at(-1);
    assert.ok(nombreEntrada);
    const entrada = documento.components?.schemas?.[nombreEntrada];
    assert.ok(entrada && 'properties' in entrada);
    assert.equal(entrada.additionalProperties, false);
    assert.ok(!entrada.properties?.['empresa_id']);
    if (metodo === 'post') {
      for (const campo of [
        'nombre',
        'tipo',
        'unidad_id',
        'impuesto_id',
        'precio_venta',
        'controla_inventario',
      ])
        assert.ok(entrada.required?.includes(campo));
    } else assert.ok(entrada.required?.includes('version'));
    const respuesta = operacion.responses?.[estado];
    assert.ok(respuesta && 'content' in respuesta);
    const referenciaSalida = respuesta.content?.['application/json']?.schema;
    assert.ok(referenciaSalida && '$ref' in referenciaSalida);
    const nombreSalida = referenciaSalida.$ref.split('/').at(-1);
    assert.ok(nombreSalida);
    const salida = documento.components?.schemas?.[nombreSalida];
    assert.ok(salida && 'properties' in salida);
    for (const campo of [
      'id',
      'nombre',
      'costo',
      'precio_venta',
      'activo',
      'eliminado_en',
      'version',
    ])
      assert.ok(salida.properties?.[campo]);
    assert.ok(!salida.required?.includes('costo'));
  }
});
