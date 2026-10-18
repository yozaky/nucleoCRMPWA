import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { app, cliente, cuentaVerificada, empresaDelCorreo, origen, post } from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import {
  authAccesoRespuestaSchema,
  productoRespuestaSchema,
  productosListaRespuestaSchema,
} from '../packages/shared/dist/index.js';

const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/node_modules/@nestjs/swagger/dist/index.js')} */
const { SwaggerModule, DocumentBuilder } = requireApi('@nestjs/swagger');
const { cleanupOpenApiDoc } = requireApi('nestjs-zod');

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
        `UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='negocio')
        WHERE empresa_id=$1`,
        [cuenta.id],
      );
    await cliente.query(
      `UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave=$2)
      WHERE id=$1`,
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

/** @param {string} ruta @param {string} token @param {Record<string,string>} cabeceras */
function get(ruta = 'productos', token = '', cabeceras = {}) {
  return fetch(`${origen.replace(/\/auth$/, '')}/${ruta}`, {
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...cabeceras },
  });
}

/** @param {Response} respuesta @param {number} estado @param {string} codigo */
async function error(respuesta, estado, codigo) {
  assert.equal(respuesta.status, estado);
  assert.equal((await respuesta.json()).code, codigo);
}

/** @param {string} token @param {string} consulta @param {Record<string,string>} cabeceras */
async function listar(token, consulta = '', cabeceras = {}) {
  const respuesta = await get(`productos${consulta}`, token, cabeceras);
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  return productosListaRespuestaSchema.parse(await respuesta.json());
}

/** @param {string} token @param {string} id @param {Record<string,string>} cabeceras */
async function detalle(token, id, cabeceras = {}) {
  const respuesta = await get(`productos/${id}`, token, cabeceras);
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  return productoRespuestaSchema.parse(await respuesta.json());
}

/**
 * @typedef {object} ProductoSintetico
 * @property {string} [nombre]
 * @property {'producto'|'servicio'} [tipo]
 * @property {string|null} [sku]
 * @property {string|null} [codigo_barras]
 * @property {string|null} [categoria_id]
 * @property {string|null} [costo]
 * @property {boolean} [activo]
 * @property {boolean} [eliminado]
 */

/** @param {{id:string;membresia_id:string}} cuenta @param {ProductoSintetico} datos */
async function sembrarProducto(cuenta, datos = {}) {
  return enEmpresa(cuenta.id, async () => {
    const filas = await cliente.query(
      `INSERT INTO producto(empresa_id,nombre,tipo,sku,codigo_barras,categoria_id,
        unidad_id,impuesto_id,precio_venta,precio_incluye_iva,costo,controla_inventario,
        stock_minimo,activo,eliminado_en,descripcion,clave_prod_serv_sat,creado_por,actualizado_por)
      SELECT $1,$2,$3,$4,$5,$6,u.id,i.id,'1234.50',true,$7,$8,'2.125',$9,
        CASE WHEN $10::boolean THEN now() ELSE NULL END,
        'Descripción sintética del catálogo','01010101',$11,$11
      FROM unidad_medida u CROSS JOIN impuesto i
      WHERE i.empresa_id IS NULL AND i.clave='iva_16'
      ORDER BY u.id LIMIT 1 RETURNING id::text`,
      [
        cuenta.id,
        datos.nombre ?? 'Producto sintético',
        datos.tipo ?? 'producto',
        datos.sku ?? null,
        datos.codigo_barras ?? null,
        datos.categoria_id ?? null,
        datos.costo === undefined ? '78.90' : datos.costo,
        datos.tipo !== 'servicio',
        datos.activo ?? true,
        datos.eliminado ?? false,
        cuenta.membresia_id,
      ],
    );
    const fila = /** @type {{ id: string }|undefined} */ (filas.rows[0]);
    assert.ok(fila);
    return fila.id;
  });
}

/** @param {string} empresa @param {string} nombre */
async function sembrarCategoria(empresa, nombre) {
  return enEmpresa(empresa, async () => {
    const filas = await cliente.query(
      'INSERT INTO categoria_producto(empresa_id,nombre) VALUES($1,$2) RETURNING id::text',
      [empresa, nombre],
    );
    const fila = /** @type {{ id: string }|undefined} */ (filas.rows[0]);
    assert.ok(fila);
    return fila.id;
  });
}

test('el catálogo vacío conserva el contrato público y termina la paginación', async () => {
  const { tokens } = await iniciar();
  assert.deepEqual(await listar(tokens.access_token), { datos: [], siguiente_cursor: null });
});

for (const rol of /** @type {const} */ (['dueno', 'vendedor', 'caja_almacen', 'contador'])) {
  test(`el rol ${rol} consulta lista y detalle con la protección de costos vigente`, async () => {
    const { tokens, cuenta } = await iniciar(rol);
    const conCosto = await sembrarProducto(cuenta, {
      nombre: 'Producto con costo sintético',
      sku: 'SKU-SINTETICO',
      codigo_barras: '7501234567893',
    });
    const sinCosto = await sembrarProducto(cuenta, {
      nombre: 'Servicio sin costo',
      tipo: 'servicio',
      costo: null,
    });
    const lista = await listar(tokens.access_token);
    assert.equal(lista.datos.length, 2);
    const puedeVerCostos = rol === 'dueno' || rol === 'contador';
    for (const id of [conCosto, sinCosto]) {
      const fila = lista.datos.find((f) => f.id === id);
      assert.ok(fila);
      const producto = await detalle(tokens.access_token, id);
      assert.deepEqual(producto, fila);
      assert.equal(producto.empresa_id, cuenta.id);
      assert.equal(producto.precio_venta, '1234.50');
      assert.equal(producto.stock_minimo, '2.125');
      assert.equal(producto.version, 1);
      assert.equal(producto.creado_por, cuenta.membresia_id);
      assert.equal(producto.actualizado_por, cuenta.membresia_id);
      assert.equal(producto.eliminado_en, null);
      assert.equal(Object.hasOwn(fila, 'costo'), puedeVerCostos);
      assert.equal(Object.hasOwn(producto, 'costo'), puedeVerCostos);
      if (puedeVerCostos) assert.equal(producto.costo, id === conCosto ? '78.90' : null);
    }
    if (!puedeVerCostos) {
      const respuesta = await get('productos', tokens.access_token);
      const cuerpo = await respuesta.text();
      assert.equal(respuesta.status, 200);
      assert.ok(!cuerpo.includes('"costo"'));
      assert.ok(!cuerpo.includes('78.90'));
    }
  });
}

test('dos empresas reciben solo sus productos y las cabeceras no cambian la sesión', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const propio = await sembrarProducto(a.cuenta, { nombre: 'Producto de empresa A' });
  const ajeno = await sembrarProducto(b.cuenta, { nombre: 'Producto de empresa B' });
  const cabeceras = { 'X-Empresa': b.cuenta.id, 'X-Empresa-Id': b.cuenta.id };
  assert.deepEqual(
    (await listar(a.tokens.access_token, '', cabeceras)).datos.map((f) => f.id),
    [propio],
  );
  assert.equal((await detalle(a.tokens.access_token, propio, cabeceras)).empresa_id, a.cuenta.id);
  await error(
    await get(`productos/${ajeno}`, a.tokens.access_token, cabeceras),
    404,
    'NO_ENCONTRADO',
  );
  await error(
    await get('productos/01999999-0000-7000-8000-000000000001', a.tokens.access_token),
    404,
    'NO_ENCONTRADO',
  );
  assert.deepEqual(
    (await listar(b.tokens.access_token)).datos.map((f) => f.id),
    [ajeno],
  );
  const visibles = await enEmpresa(a.cuenta.id, () =>
    cliente.query('SELECT id::text FROM producto WHERE id=ANY($1::uuid[])', [[propio, ajeno]]),
  );
  assert.deepEqual(visibles.rows, [{ id: propio }]);
});

test('un producto inactivo se puede consultar y uno retirado no aparece ni por id ni por filtro', async () => {
  const { tokens, cuenta } = await iniciar();
  const activo = await sembrarProducto(cuenta, { nombre: 'Producto activo' });
  const inactivo = await sembrarProducto(cuenta, { nombre: 'Producto inactivo', activo: false });
  const eliminado = await sembrarProducto(cuenta, { nombre: 'Producto retirado', eliminado: true });
  assert.deepEqual(
    (await listar(tokens.access_token)).datos.map((f) => f.id),
    [activo, inactivo].sort(),
  );
  assert.equal((await detalle(tokens.access_token, inactivo)).activo, false);
  assert.deepEqual(
    (await listar(tokens.access_token, '?activo=false')).datos.map((f) => f.id),
    [inactivo],
  );
  assert.deepEqual((await listar(tokens.access_token, '?q=retirado')).datos, []);
  await error(await get(`productos/${eliminado}`, tokens.access_token), 404, 'NO_ENCONTRADO');
});

test('el cursor recorre productos activos e inactivos sin repetir ni saltar filas retiradas', async () => {
  const { tokens, cuenta } = await iniciar();
  const ids = [];
  for (let indice = 0; indice < 5; indice++)
    ids.push(
      await sembrarProducto(cuenta, {
        nombre: `Producto paginado ${indice}`,
        activo: indice % 2 === 0,
      }),
    );
  await sembrarProducto(cuenta, { nombre: 'No se pagina', eliminado: true });
  const encontrados = [];
  let cursor = '';
  do {
    const pagina = await listar(
      tokens.access_token,
      `?limit=2${cursor ? `&cursor=${cursor}` : ''}`,
    );
    assert.ok(pagina.datos.length >= 1 && pagina.datos.length <= 2);
    encontrados.push(...pagina.datos.map((f) => f.id));
    cursor = pagina.siguiente_cursor ?? '';
    assert.ok(encontrados.length <= 5);
  } while (cursor);
  assert.deepEqual(encontrados, ids.sort());
  assert.equal(new Set(encontrados).size, 5);
});

test('la búsqueda encuentra nombres con o sin acentos, SKU, código de barras y escritura parecida', async () => {
  const { tokens, cuenta } = await iniciar();
  const jose = await sembrarProducto(cuenta, { nombre: 'José' });
  const herramienta = await sembrarProducto(cuenta, { nombre: 'Herramientas' });
  const sku = await sembrarProducto(cuenta, {
    nombre: 'Artículo por referencia',
    sku: 'CLAVE-ZX42',
  });
  const barras = await sembrarProducto(cuenta, {
    nombre: 'Artículo por código',
    codigo_barras: '7509876543210',
  });
  for (const [q, id] of /** @type {Array<[string,string]>} */ ([
    ['jose', jose],
    ['José', jose],
    ['herramietas', herramienta],
    ['clave-zx42', sku],
    ['7509876543210', barras],
  ]))
    assert.deepEqual(
      (await listar(tokens.access_token, `?q=${encodeURIComponent(q)}`)).datos.map((f) => f.id),
      [id],
    );
});

test('comodines y fragmentos SQL se buscan como texto literal sin ampliar el catálogo', async () => {
  const { tokens, cuenta } = await iniciar();
  const literal = await sembrarProducto(cuenta, { nombre: 'Producto 100%_sintético' });
  await sembrarProducto(cuenta, { nombre: 'Producto ordinario' });
  for (const q of ['%', '_'])
    assert.deepEqual(
      (await listar(tokens.access_token, `?q=${encodeURIComponent(q)}`)).datos.map((f) => f.id),
      [literal],
    );
  assert.deepEqual(
    (await listar(tokens.access_token, `?q=${encodeURIComponent("' OR 1=1 --")}`)).datos,
    [],
  );
});

test('los filtros de categoría, tipo y actividad se combinan sin incorporar registros de otra categoría', async () => {
  const { tokens, cuenta } = await iniciar();
  const categoria = await sembrarCategoria(cuenta.id, 'Categoría principal');
  const otra = await sembrarCategoria(cuenta.id, 'Otra categoría');
  const producto = await sembrarProducto(cuenta, {
    nombre: 'Producto de categoría',
    categoria_id: categoria,
  });
  const servicio = await sembrarProducto(cuenta, {
    nombre: 'Servicio inactivo',
    tipo: 'servicio',
    categoria_id: categoria,
    activo: false,
  });
  await sembrarProducto(cuenta, { nombre: 'Producto de otra categoría', categoria_id: otra });
  await sembrarProducto(cuenta, { nombre: 'Servicio sin categoría', tipo: 'servicio' });
  for (const [consulta, ids] of /** @type {Array<[string,string[]]>} */ ([
    [`?categoria_id=${categoria}`, [producto, servicio].sort()],
    [`?categoria_id=${categoria}&tipo=producto&activo=true`, [producto]],
    [`?categoria_id=${categoria}&tipo=servicio&activo=false`, [servicio]],
    [`?categoria_id=${otra}&tipo=servicio`, []],
    ['?categoria_id=01999999-0000-7000-8000-000000000001', []],
  ])) {
    assert.deepEqual(
      (await listar(tokens.access_token, consulta)).datos.map((f) => f.id),
      ids,
    );
  }
});

test('las entradas estrictas rechazan ids, cursores, filtros y parámetros de servidor inválidos', async () => {
  const { tokens, cuenta } = await iniciar();
  for (const consulta of [
    'limit=0',
    'limit=51',
    'limit=1.5',
    'limit=2&limit=3',
    'cursor=ajeno',
    'categoria_id=ajena',
    'tipo=otro',
    'activo=1',
    'activo=True',
    'activo=',
    'activo=true&activo=false',
    `empresa_id=${cuenta.id}`,
    'costo=0',
    'orden=nombre',
    `q=${'x'.repeat(201)}`,
    'q=uno&q=dos',
  ])
    await error(await get(`productos?${consulta}`, tokens.access_token), 400, 'VALIDACION');
  for (const id of ['incorrecto', '11111111-1111-4111-8111-111111111111'])
    await error(await get(`productos/${id}`, tokens.access_token), 400, 'VALIDACION');
});

test('el catálogo requiere JWT y cerrar sesión revoca lista y detalle', async () => {
  const { tokens, cuenta } = await iniciar();
  const id = await sembrarProducto(cuenta);
  assert.equal((await get()).status, 401);
  assert.equal((await get(`productos/${id}`)).status, 401);
  assert.equal(
    (await post('logout', { refresh_token: tokens.refresh_token }, { 'X-Client': 'native' }))
      .status,
    200,
  );
  assert.equal((await get('productos', tokens.access_token)).status, 401);
  assert.equal((await get(`productos/${id}`, tokens.access_token)).status, 401);
});

test('retirar inventario.ver con un rol privado bloquea las consultas sin renovar JWT', async () => {
  const { tokens, cuenta } = await iniciar();
  const id = await sembrarProducto(cuenta);
  await enEmpresa(cuenta.id, async () => {
    const filas = await cliente.query(
      `INSERT INTO rol(empresa_id,clave,nombre,es_sistema)
      VALUES($1,'dueno','Rol sintético sin permisos',false) RETURNING id`,
      [cuenta.id],
    );
    await cliente.query('UPDATE membresia SET rol_id=$2 WHERE id=$1', [
      cuenta.membresia_id,
      filas.rows[0].id,
    ]);
  });
  try {
    for (const ruta of ['productos', `productos/${id}`])
      await error(await get(ruta, tokens.access_token), 403, 'SIN_PERMISO');
  } finally {
    await enEmpresa(cuenta.id, async () => {
      await cliente.query(
        `UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave='dueno') WHERE id=$1`,
        [cuenta.membresia_id],
      );
      await cliente.query('DELETE FROM rol WHERE empresa_id=$1', [cuenta.id]);
    });
  }
  assert.equal((await detalle(tokens.access_token, id)).id, id);
});

test('cualquiera de CRM, ventas o inventario habilita la consulta y sin módulos se rechaza', async () => {
  const { tokens, cuenta } = await iniciar();
  const id = await sembrarProducto(cuenta);
  assert.equal((await detalle(tokens.access_token, id)).id, id);
  await enEmpresa(cuenta.id, () =>
    cliente.query(
      `INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor)
    SELECT empresa_id,id,'capacidad','crm',0 FROM suscripcion WHERE empresa_id=$1`,
      [cuenta.id],
    ),
  );
  for (const ruta of ['productos', `productos/${id}`])
    await error(await get(ruta, tokens.access_token), 403, 'CAPACIDAD_NO_DISPONIBLE');
  for (const modulo of ['ventas', 'inventario']) {
    await enEmpresa(cuenta.id, async () => {
      await cliente.query(
        "UPDATE suscripcion_ajuste SET valor=0 WHERE empresa_id=$1 AND tipo='capacidad'",
        [cuenta.id],
      );
      await cliente.query(
        `INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor)
        SELECT empresa_id,id,'capacidad',$2,1 FROM suscripcion WHERE empresa_id=$1`,
        [cuenta.id, modulo],
      );
    });
    assert.deepEqual(
      (await listar(tokens.access_token)).datos.map((f) => f.id),
      [id],
    );
    assert.equal((await detalle(tokens.access_token, id)).id, id);
  }
});

test('la suscripción vencida conserva la lectura y cancelada rechaza lista y detalle', async () => {
  const { tokens, cuenta } = await iniciar();
  const id = await sembrarProducto(cuenta);
  for (const estado of ['vencida', 'cancelada']) {
    await enEmpresa(cuenta.id, () =>
      cliente.query('UPDATE suscripcion SET estado=$2 WHERE empresa_id=$1', [cuenta.id, estado]),
    );
    for (const ruta of ['productos', `productos/${id}`])
      assert.equal((await get(ruta, tokens.access_token)).status, estado === 'vencida' ? 200 : 403);
  }
});

test('OpenAPI describe consultas autenticadas, filtros y costo opcional en lista y detalle', () => {
  /** @type {ReturnType<typeof SwaggerModule.createDocument>} */
  const documento = cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build()),
  );
  for (const ruta of ['/api/v1/productos', '/api/v1/productos/{id}']) {
    const operacion = documento.paths[ruta]?.get;
    assert.ok(operacion);
    assert.ok(operacion.security?.some((s) => Object.hasOwn(s, 'bearer')));
    if (ruta === '/api/v1/productos')
      for (const nombre of ['limit', 'cursor', 'q', 'categoria_id', 'tipo', 'activo'])
        assert.ok(operacion.parameters?.some((p) => 'name' in p && p.name === nombre));
    const respuesta = operacion.responses?.['200'];
    assert.ok(respuesta && 'content' in respuesta);
    const referencia = respuesta.content?.['application/json']?.schema;
    assert.ok(referencia && '$ref' in referencia);
    const nombre = referencia.$ref.split('/').at(-1);
    assert.ok(nombre);
    const contrato = documento.components?.schemas?.[nombre];
    assert.ok(contrato && 'properties' in contrato);
    let producto = contrato;
    if (ruta === '/api/v1/productos') {
      assert.ok(contrato.properties?.['siguiente_cursor']);
      const datos = contrato.properties?.['datos'];
      assert.ok(datos && 'items' in datos && datos.items);
      if ('$ref' in datos.items) {
        const nombreProducto = datos.items.$ref.split('/').at(-1);
        assert.ok(nombreProducto);
        const esquema = documento.components?.schemas?.[nombreProducto];
        assert.ok(esquema && 'properties' in esquema);
        producto = esquema;
      } else producto = datos.items;
    }
    assert.ok('properties' in producto);
    for (const campo of [
      'id',
      'nombre',
      'precio_venta',
      'costo',
      'categoria_id',
      'activo',
      'version',
    ])
      assert.ok(producto.properties?.[campo]);
    assert.ok(!producto.required?.includes('costo'));
  }
});
