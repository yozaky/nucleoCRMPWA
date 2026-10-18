import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { app, cliente, cuentaVerificada, empresaDelCorreo, origen, post } from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import {
  authAccesoRespuestaSchema,
  almacenSchema,
  categoriaProductoSchema,
  crearId,
  existenciaSchema,
  productoRespuestaSchema,
  syncBootstrapRespuestaSchema,
  syncPullRespuestaSchema,
} from '../packages/shared/dist/index.js';

const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/src/auth/seguridad.js')} */
const { AccessTokenService, crearTokenOpaco } = requireApi('./dist/auth/seguridad.js');

async function iniciar() {
  const datos = await cuentaVerificada();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  const r = await post(
    'login',
    { correo: datos.correo, password: datos.password },
    { 'X-Client': 'native' },
  );
  assert.equal(r.status, 200);
  return { cuenta, datos, tokens: authAccesoRespuestaSchema.parse(await r.json()) };
}
/** @template T @param {string} empresa @param {()=>Promise<T>} accion */
async function sql(empresa, accion) {
  await cliente.query('BEGIN');
  try {
    await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [empresa]);
    const valor = await accion();
    await cliente.query('COMMIT');
    return valor;
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  }
}
/** @param {string} token @param {'bootstrap'|'pull'} ruta @param {Record<string,string>} consulta */
function solicitar(token, ruta = 'bootstrap', consulta = {}) {
  return fetch(`${origen.replace(/\/auth$/, '')}/sync/${ruta}?${new URLSearchParams(consulta)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}
/** @param {string} token @param {'bootstrap'|'pull'} ruta @param {Record<string,string>} consulta */
async function descargar(token, ruta = 'bootstrap', consulta = {}) {
  /** @type {import('../packages/shared/dist/index.js').CambioSync[]} */ const cambios = [];
  let parametros = consulta;
  const cursores = new Set();
  /** @type {import('../packages/shared/dist/index.js').CambioSync['entidad'][]} */
  let entidades = [];
  for (let n = 0; n < 200; n++) {
    const r = await solicitar(token, ruta, parametros);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    const cuerpo = await r.json();
    const inicial = ruta === 'bootstrap' ? syncBootstrapRespuestaSchema.parse(cuerpo) : null;
    const pagina = inicial ?? syncPullRespuestaSchema.parse(cuerpo);
    if (inicial) entidades = inicial.entidades;
    cambios.push(...pagina.cambios);
    if (!pagina.siguiente_cursor) {
      assert.ok(pagina.cursor);
      return { cambios, cursor: pagina.cursor, entidades };
    }
    assert.equal(cursores.has(pagina.siguiente_cursor), false);
    cursores.add(pagina.siguiente_cursor);
    parametros = { ...consulta, cursor: pagina.siguiente_cursor };
  }
  throw new Error('La descarga excedió el máximo de páginas de la prueba.');
}

/** @param {Awaited<ReturnType<typeof iniciar>>} usuario @param {number} cantidad */
async function sembrar(usuario, cantidad = 1) {
  return sql(usuario.cuenta.id, async () => {
    const categoria = await cliente.query(
      "INSERT INTO categoria_producto(empresa_id,nombre) VALUES($1,'Categoría sintética') RETURNING id::text",
      [usuario.cuenta.id],
    );
    const almacen = await cliente.query(
      'SELECT id::text FROM almacen WHERE empresa_id=$1 ORDER BY id LIMIT 1',
      [usuario.cuenta.id],
    );
    assert.equal(almacen.rowCount, 1);
    const filas = await cliente.query(
      `INSERT INTO producto(empresa_id,nombre,tipo,categoria_id,unidad_id,impuesto_id,precio_venta,precio_incluye_iva,costo,controla_inventario,stock_minimo,activo)
    SELECT $1,'Producto sintético '||n,'producto',$2,(SELECT id FROM unidad_medida ORDER BY id LIMIT 1),
    (SELECT id FROM impuesto WHERE empresa_id IS NULL AND clave='iva_16'),1234.50,true,78.90,true,0.125,MOD(n,2)=1 FROM generate_series(1,$3::int) n RETURNING id::text`,
      [usuario.cuenta.id, categoria.rows[0].id, cantidad],
    );
    const ids = filas.rows.map((f) => String(f.id));
    const existencia = await cliente.query(
      `INSERT INTO existencia(empresa_id,almacen_id,producto_id,cantidad)
    VALUES($1,$2,$3,-0.125) RETURNING id::text`,
      [usuario.cuenta.id, almacen.rows[0].id, ids[0]],
    );
    return {
      categoria: String(categoria.rows[0].id),
      almacen: String(almacen.rows[0].id),
      productos: ids,
      existencia: String(existencia.rows[0].id),
    };
  });
}

/** @param {Awaited<ReturnType<typeof iniciar>>} usuario @param {'vendedor'|'caja_almacen'|'contador'} rol */
async function miembro(usuario, rol) {
  const otra = await iniciar();
  return sql(usuario.cuenta.id, async () => {
    const m = await cliente.query(
      `INSERT INTO membresia(empresa_id,usuario_id,rol_id)
    SELECT $1,$2,id FROM rol WHERE empresa_id IS NULL AND clave=$3 RETURNING id::text`,
      [usuario.cuenta.id, otra.cuenta.usuario_id, rol],
    );
    const s = await cliente.query(
      `INSERT INTO sesion(usuario_id,empresa_id,refresh_hash,familia_id,expira_en)
    VALUES($1,$2,$3,uuidv7(),now()+interval '30 days') RETURNING id::text`,
      [otra.cuenta.usuario_id, usuario.cuenta.id, crearTokenOpaco().hash],
    );
    return app.get(AccessTokenService).crear(
      {
        empresa_id: usuario.cuenta.id,
        usuario_id: otra.cuenta.usuario_id,
        membresia_id: String(m.rows[0].id),
        rol,
      },
      String(s.rows[0].id),
    );
  });
}

test('bootstrap pagina más de 50 productos y catálogos con precisión y aislamiento', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const datos = await sembrar(a, 53);
  const ajenos = await sembrar(b, 2);
  const descarga = await descargar(a.tokens.access_token, 'bootstrap', { limit: '7' });
  const productos = descarga.cambios.filter((c) => c.entidad === 'producto');
  assert.equal(productos.length, 53);
  assert.equal(new Set(productos.map((c) => c.id)).size, 53);
  assert.equal(
    productos.some((c) => ajenos.productos.includes(c.id)),
    false,
  );
  assert.ok(
    descarga.cambios.some((c) => c.entidad === 'categoria_producto' && c.id === datos.categoria),
  );
  assert.ok(descarga.cambios.some((c) => c.entidad === 'almacen' && c.id === datos.almacen));
  for (const cambio of descarga.cambios) {
    if (cambio.entidad === 'categoria_producto')
      assert.equal(categoriaProductoSchema.parse(cambio.datos).empresa_id, a.cuenta.id);
    if (cambio.entidad === 'almacen')
      assert.equal(almacenSchema.parse(cambio.datos).empresa_id, a.cuenta.id);
  }
  assert.equal(
    descarga.cambios.some((c) => c.entidad === 'existencia'),
    false,
  );
  for (const cambio of productos) {
    const fila = productoRespuestaSchema.parse(cambio.datos);
    assert.equal(fila.empresa_id, a.cuenta.id);
    assert.equal(fila.precio_venta, '1234.50');
    assert.equal(fila.costo, '78.90');
    assert.equal(fila.stock_minimo, '0.125');
  }
  assert.equal(productos.filter((c) => c.datos?.['activo'] === false).length, 26);
});

for (const rol of /** @type {const} */ (['vendedor', 'caja_almacen', 'contador']))
  test(`sync proyecta costo vigente para ${rol} en bootstrap y pull`, async () => {
    const usuario = await iniciar();
    await sql(usuario.cuenta.id, () =>
      cliente.query(
        "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='negocio') WHERE empresa_id=$1",
        [usuario.cuenta.id],
      ),
    );
    await sembrar(usuario);
    const token = await miembro(usuario, rol);
    for (const ruta of /** @type {const} */ (['bootstrap', 'pull'])) {
      const descarga = await descargar(token, ruta);
      const fila = descarga.cambios.find((c) => c.entidad === 'producto');
      assert.ok(fila?.datos);
      const datos = productoRespuestaSchema.parse(fila.datos);
      assert.equal(Object.hasOwn(datos, 'costo'), rol === 'contador');
      if (rol === 'contador') assert.equal(datos.costo, '78.90');
      else assert.equal(JSON.stringify(descarga).includes('78.90'), false);
    }
  });

test('existencias requiere inventario y conserva milésimas negativas aunque el producto esté retirado', async () => {
  const usuario = await iniciar();
  const datos = await sembrar(usuario);
  const otro = await iniciar();
  const ajenos = await sembrar(otro);
  await sql(usuario.cuenta.id, async () => {
    await cliente.query(
      "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='negocio') WHERE empresa_id=$1",
      [usuario.cuenta.id],
    );
    await cliente.query('UPDATE producto SET eliminado_en=now(),activo=false WHERE id=$1', [
      datos.productos[0],
    ]);
  });
  const descarga = await descargar(usuario.tokens.access_token);
  assert.ok(descarga.entidades.includes('existencia'));
  const fila = descarga.cambios.find((c) => c.id === datos.existencia);
  assert.ok(fila);
  assert.equal(
    descarga.cambios.some((c) => c.id === ajenos.existencia),
    false,
  );
  assert.equal(existenciaSchema.parse(fila.datos).cantidad, '-0.125');
  assert.equal(
    descarga.cambios.some((c) => c.id === datos.productos[0]),
    false,
  );
});

test('pull conserva microsegundos y descarga versiones y retiradas de producto, categoría y almacén', async () => {
  const usuario = await iniciar();
  const datos = await sembrar(usuario, 3);
  await sql(usuario.cuenta.id, async () => {
    for (const id of datos.productos)
      await cliente.query("UPDATE producto SET nombre='Ajustado' WHERE id=$1", [id]);
  });
  const inicial = await descargar(usuario.tokens.access_token);
  await sql(usuario.cuenta.id, async () => {
    await cliente.query('UPDATE producto SET eliminado_en=now(),activo=false WHERE id=$1', [
      datos.productos[0],
    ]);
    await cliente.query('UPDATE categoria_producto SET eliminado_en=now() WHERE id=$1', [
      datos.categoria,
    ]);
    await cliente.query(
      'UPDATE almacen SET eliminado_en=now(),activo=false,es_principal=false WHERE id=$1',
      [datos.almacen],
    );
  });
  const pull = await descargar(usuario.tokens.access_token, 'pull', {
    cursor: inicial.cursor,
    limit: '1',
  });
  for (const id of [datos.productos[0], datos.categoria, datos.almacen]) {
    const fila = pull.cambios.find((c) => c.id === id);
    assert.ok(fila);
    assert.equal(fila.accion, 'delete');
    assert.equal(fila.datos, null);
    assert.ok(fila.version >= 2);
  }
});

test('cursor discrimina filas con microsegundos dentro del mismo milisegundo y páginas repetidas', async () => {
  const usuario = await iniciar();
  const datos = await sembrar(usuario, 3);
  // Solo el migrador puede deshabilitar el trigger; INSERT acepta timestamps precisos sin tocarlo.
  const ids = [crearId(), crearId(), crearId()];
  await sql(usuario.cuenta.id, async () => {
    for (const [n, id] of ids.entries())
      await cliente.query(
        `INSERT INTO producto(id,empresa_id,nombre,tipo,unidad_id,impuesto_id,precio_venta,precio_incluye_iva,controla_inventario,actualizado_en)
      SELECT $1,empresa_id,'Precisión sintética','servicio',unidad_id,impuesto_id,1,false,false,$3::timestamptz FROM producto WHERE id=$2`,
        [id, datos.productos[0], `2026-01-01T00:00:00.00000${3 - n}Z`],
      );
  });
  const descarga = await descargar(usuario.tokens.access_token, 'pull', { limit: '1' });
  assert.deepEqual(
    descarga.cambios.filter((c) => ids.includes(c.id)).map((c) => c.id),
    [...ids].reverse(),
  );
});

test('bajar límite de productos conserva el catálogo completo de consulta', async () => {
  const usuario = await iniciar();
  await sembrar(usuario, 3);
  await sql(usuario.cuenta.id, () =>
    cliente.query(
      `INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor)
    SELECT empresa_id,id,'limite','productos',1 FROM suscripcion WHERE empresa_id=$1`,
      [usuario.cuenta.id],
    ),
  );
  assert.equal(
    (await descargar(usuario.tokens.access_token)).cambios.filter((c) => c.entidad === 'producto')
      .length,
    3,
  );
});

test('cambio de permisos invalida el cursor y la siguiente descarga omite costo sin cambiar la versión', async () => {
  const usuario = await iniciar();
  const datos = await sembrar(usuario);
  const inicial = await descargar(usuario.tokens.access_token);
  await sql(usuario.cuenta.id, () =>
    cliente.query(
      "UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave='caja_almacen') WHERE id=$1",
      [usuario.cuenta.membresia_id],
    ),
  );
  const acceso = await post(
    'login',
    { correo: usuario.datos.correo, password: usuario.datos.password },
    { 'X-Client': 'native' },
  );
  assert.equal(acceso.status, 200);
  const token = authAccesoRespuestaSchema.parse(await acceso.json()).access_token;
  const invalida = await solicitar(token, 'pull', { cursor: inicial.cursor });
  assert.equal(invalida.status, 409);
  const descarga = await descargar(token);
  const fila = descarga.cambios.find((c) => c.id === datos.productos[0]);
  assert.ok(fila?.datos);
  assert.equal(Object.hasOwn(fila.datos, 'costo'), false);
  assert.equal(fila.version, 1);
});

test('las descargas de catálogo no incluyen archivos privados ni registran escrituras offline', async () => {
  const usuario = await iniciar();
  await sembrar(usuario);
  const descarga = await descargar(usuario.tokens.access_token);
  for (const clave of ['ruta_storage', 'miniatura_ruta_storage', 'sha256', 'nombre_original'])
    assert.equal(JSON.stringify(descarga).includes(clave), false);
  const r = await peticionPush(usuario.tokens.access_token);
  assert.equal(r.status, 200);
  const resultado = await r.json();
  assert.equal(resultado.resultados[0].estado, 'rechazada');
});
/** @param {string} token */
function peticionPush(token) {
  return fetch(`${origen.replace(/\/auth$/, '')}/sync/push`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      operaciones: [
        {
          op_id: crearId(),
          entidad: 'producto',
          entidad_id: crearId(),
          tipo: 'producto.crear',
          base_version: null,
          datos: { nombre: 'No permitido sin conexión' },
          creada_en: new Date().toISOString(),
        },
      ],
    }),
  });
}

test('retirar inventario.ver invalida el checkpoint y no deja catálogos disponibles sin permiso', async () => {
  const usuario = await iniciar();
  await sembrar(usuario);
  const inicial = await descargar(usuario.tokens.access_token);
  await sql(usuario.cuenta.id, async () => {
    const rol = await cliente.query(
      "INSERT INTO rol(empresa_id,clave,nombre,es_sistema) VALUES($1,'dueno','Rol sintético sin permisos',false) RETURNING id",
      [usuario.cuenta.id],
    );
    await cliente.query('UPDATE membresia SET rol_id=$2 WHERE id=$1', [
      usuario.cuenta.membresia_id,
      rol.rows[0].id,
    ]);
  });
  assert.equal(
    (await solicitar(usuario.tokens.access_token, 'pull', { cursor: inicial.cursor })).status,
    409,
  );
  const descarga = await descargar(usuario.tokens.access_token);
  assert.deepEqual(descarga.entidades, []);
  assert.deepEqual(descarga.cambios, []);
});
