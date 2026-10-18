import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { app, cliente, cuentaVerificada, empresaDelCorreo, origen, post } from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import {
  authAccesoRespuestaSchema,
  categoriaProductoSchema,
  categoriasListaRespuestaSchema,
} from '../packages/shared/dist/index.js';

const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/node_modules/@nestjs/swagger/dist/index.js')} */
const { SwaggerModule, DocumentBuilder } = requireApi('@nestjs/swagger');
const { cleanupOpenApiDoc } = requireApi('nestjs-zod');
/** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
const { BitacoraService } = requireApi('./dist/common/bitacora.service.js');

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
    if (rol === 'contador') {
      await cliente.query(
        `UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='negocio')
        WHERE empresa_id=$1`,
        [cuenta.id],
      );
    }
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

/**
 * @param {'GET'|'POST'|'PATCH'|'DELETE'} metodo
 * @param {string} ruta
 * @param {string} token
 * @param {unknown} datos
 * @param {Record<string,string>} cabeceras
 */
function peticion(metodo, ruta = 'categorias', token = '', datos = undefined, cabeceras = {}) {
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
  assert.equal((await respuesta.json()).code, codigo);
}

/** @param {string} token @param {string} nombre @param {string|null|undefined} padre_id */
async function crear(token, nombre, padre_id = undefined) {
  const respuesta = await peticion('POST', 'categorias', token, { nombre, padre_id });
  assert.equal(respuesta.status, 201);
  return categoriaProductoSchema.parse(await respuesta.json());
}

/** @param {string} token @param {string} consulta */
async function listar(token, consulta = '') {
  const respuesta = await peticion('GET', `categorias${consulta}`, token);
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  return categoriasListaRespuestaSchema.parse(await respuesta.json());
}

/** @param {string} empresa @param {string} nombre */
async function sembrarCategoria(empresa, nombre) {
  return enEmpresa(empresa, async () => {
    const filas = await cliente.query(
      'INSERT INTO categoria_producto(empresa_id,nombre) VALUES($1,$2) RETURNING id::text,version',
      [empresa, nombre],
    );
    const fila = /** @type {{ id: string; version: number }|undefined} */ (filas.rows[0]);
    assert.ok(fila);
    return fila;
  });
}

test('el CRUD conserva autoría, jerarquía, versión y la evidencia del borrado lógico', async () => {
  const { tokens, cuenta } = await iniciar();
  const token = tokens.access_token;
  const raiz = await crear(token, '  Catálogo sintético  ');
  assert.equal(raiz.nombre, 'Catálogo sintético');
  assert.equal(raiz.empresa_id, cuenta.id);
  assert.equal(raiz.padre_id, null);
  assert.equal(raiz.version, 1);
  assert.equal(raiz.creado_por, cuenta.membresia_id);
  const hija = await crear(token, 'Subcategoría sintética', raiz.id);
  assert.equal(hija.padre_id, raiz.id);
  const consulta = await peticion('GET', `categorias/${hija.id}`, token);
  assert.equal(consulta.status, 200);
  assert.equal(consulta.headers.get('cache-control'), 'no-store');
  assert.deepEqual(categoriaProductoSchema.parse(await consulta.json()), hija);
  const edicion = await peticion('PATCH', `categorias/${hija.id}`, token, {
    version: hija.version,
    nombre: 'Categoría independiente',
    padre_id: null,
  });
  assert.equal(edicion.status, 200);
  const editada = categoriaProductoSchema.parse(await edicion.json());
  assert.equal(editada.version, 2);
  assert.equal(editada.padre_id, null);
  assert.equal(editada.actualizado_por, cuenta.membresia_id);
  const borrado = await peticion('DELETE', `categorias/${hija.id}`, token, {
    version: editada.version,
  });
  assert.equal(borrado.status, 200);
  const eliminada = categoriaProductoSchema.parse(await borrado.json());
  assert.ok(eliminada.eliminado_en);
  assert.equal(eliminada.version, 3);
  await error(await peticion('GET', `categorias/${hija.id}`, token), 404, 'NO_ENCONTRADO');
  assert.deepEqual(
    (await listar(token)).datos.map((f) => f.id),
    [raiz.id],
  );
  const evidencia = await enEmpresa(cuenta.id, () =>
    cliente.query('SELECT eliminado_en FROM categoria_producto WHERE id=$1', [hija.id]),
  );
  assert.ok(evidencia.rows[0]?.eliminado_en);
});

for (const rol of /** @type {const} */ (['dueno', 'vendedor', 'caja_almacen', 'contador'])) {
  test(`el rol ${rol} consulta categorías y solo escribe con inventario.mover`, async () => {
    const { tokens, cuenta } = await iniciar(rol);
    const token = tokens.access_token;
    const categoria = await sembrarCategoria(cuenta.id, 'Categoría del rol');
    assert.deepEqual(
      (await listar(token)).datos.map((f) => f.id),
      [categoria.id],
    );
    assert.equal((await peticion('GET', `categorias/${categoria.id}`, token)).status, 200);
    const autorizada = rol === 'dueno' || rol === 'caja_almacen';
    const alta = await peticion('POST', 'categorias', token, { nombre: 'Alta por rol' });
    const cambio = await peticion('PATCH', `categorias/${categoria.id}`, token, {
      version: 1,
      nombre: 'Cambio por rol',
    });
    const baja = await peticion('DELETE', `categorias/${categoria.id}`, token, {
      version: autorizada ? 2 : 1,
    });
    if (autorizada) {
      assert.equal(alta.status, 201);
      assert.equal(cambio.status, 200);
      assert.equal(baja.status, 200);
    } else {
      for (const respuesta of [alta, cambio, baja]) await error(respuesta, 403, 'SIN_PERMISO');
    }
  });
}

test('retirar permisos mediante un rol privado bloquea consultas y cambios sin renovar JWT', async () => {
  const { tokens, cuenta } = await iniciar();
  const categoria = await crear(tokens.access_token, 'Categoría antes de retirar permisos');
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
    for (const [
      metodo,
      ruta,
      datos,
    ] of /** @type {Array<['GET'|'POST'|'PATCH'|'DELETE',string,unknown]>} */ ([
      ['GET', 'categorias', undefined],
      ['GET', `categorias/${categoria.id}`, undefined],
      ['POST', 'categorias', { nombre: 'Alta sin permiso' }],
      ['PATCH', `categorias/${categoria.id}`, { version: 1, nombre: 'Cambio sin permiso' }],
      ['DELETE', `categorias/${categoria.id}`, { version: 1 }],
    ]))
      await error(await peticion(metodo, ruta, tokens.access_token, datos), 403, 'SIN_PERMISO');
  } finally {
    // Restablecer el rol permite cerrar las relaciones sintéticas incluso si falla la prueba.
    await enEmpresa(cuenta.id, async () => {
      await cliente.query(
        `UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave='dueno')
        WHERE id=$1`,
        [cuenta.membresia_id],
      );
      await cliente.query('DELETE FROM rol WHERE empresa_id=$1', [cuenta.id]);
    });
  }
  const vigente = categoriaProductoSchema.parse(
    await (await peticion('GET', `categorias/${categoria.id}`, tokens.access_token)).json(),
  );
  assert.equal(vigente.version, 1);
  assert.equal(vigente.nombre, categoria.nombre);
});

test('la auditoría guarda los ids del CRUD sin nombres ni cuerpos y una falla revierte evento y cambio', async () => {
  const { tokens, cuenta } = await iniciar();
  const nombreInicial = 'Nombre sintético reservado al catálogo';
  const nombreEditado = 'Nombre sintético modificado';
  const nombreRechazado = 'Nombre sintético que no debe confirmarse';
  const alta = await peticion('POST', 'categorias', tokens.access_token, { nombre: nombreInicial });
  assert.equal(alta.status, 201);
  const categoria = categoriaProductoSchema.parse(await alta.json());
  const cambio = await peticion('PATCH', `categorias/${categoria.id}`, tokens.access_token, {
    version: 1,
    nombre: nombreEditado,
  });
  assert.equal(cambio.status, 200);
  const confirmada = categoriaProductoSchema.parse(await cambio.json());
  await error(
    await peticion('PATCH', `categorias/${categoria.id}`, tokens.access_token, {
      version: 1,
      nombre: nombreRechazado,
    }),
    409,
    'VERSION_CONFLICT',
  );
  const bitacora = app.get(BitacoraService);
  const registrar = bitacora.registrar;
  bitacora.registrar = () => {
    throw new Error('Falla sintética al registrar el evento de auditoría.');
  };
  try {
    const fallida = await peticion('PATCH', `categorias/${categoria.id}`, tokens.access_token, {
      version: confirmada.version,
      nombre: nombreRechazado,
    });
    assert.equal(fallida.status, 500);
  } finally {
    bitacora.registrar = registrar;
  }
  const vigente = categoriaProductoSchema.parse(
    await (await peticion('GET', `categorias/${categoria.id}`, tokens.access_token)).json(),
  );
  assert.deepEqual(vigente, confirmada);
  const eventosPrevios = await enEmpresa(cuenta.id, () =>
    cliente.query(
      `SELECT accion,entidad_id FROM bitacora_auditoria
      WHERE empresa_id=$1 AND entidad_tipo='categoria_producto' ORDER BY id`,
      [cuenta.id],
    ),
  );
  assert.deepEqual(eventosPrevios.rows, [
    { accion: 'crear', entidad_id: categoria.id },
    { accion: 'actualizar', entidad_id: categoria.id },
  ]);
  const baja = await peticion('DELETE', `categorias/${categoria.id}`, tokens.access_token, {
    version: confirmada.version,
  });
  assert.equal(baja.status, 200);
  const eventos = await enEmpresa(cuenta.id, () =>
    cliente.query(
      `SELECT accion,entidad_tipo,entidad_id,usuario_id,creado_por,cambios,request_id,ip_truncada
      FROM bitacora_auditoria WHERE empresa_id=$1 AND entidad_tipo='categoria_producto' ORDER BY id`,
      [cuenta.id],
    ),
  );
  assert.deepEqual(
    eventos.rows.map((fila) => fila.accion),
    ['crear', 'actualizar', 'eliminar'],
  );
  assert.equal(eventos.rows.length, 3);
  const respuestas = [alta, cambio, baja];
  for (const [indice, evento] of eventos.rows.entries()) {
    assert.equal(evento.entidad_id, categoria.id);
    assert.equal(evento.usuario_id, cuenta.usuario_id);
    assert.equal(evento.creado_por, cuenta.membresia_id);
    assert.equal(evento.cambios, null);
    assert.equal(evento.ip_truncada, '127.0.0.0/24');
    assert.equal(evento.request_id, respuestas[indice]?.headers.get('x-request-id'));
  }
  const serializados = JSON.stringify(eventos.rows);
  for (const texto of [
    nombreInicial,
    nombreEditado,
    nombreRechazado,
    'nombre',
    'version',
    'padre_id',
  ])
    assert.ok(!serializados.includes(texto));
});

test('cada empresa conserva su catálogo aunque se falsifiquen cabeceras o se use un id ajeno', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const propia = await crear(a.tokens.access_token, 'Categoría de empresa A');
  const ajena = await crear(b.tokens.access_token, 'Categoría de empresa B');
  const respuesta = await peticion('GET', 'categorias', a.tokens.access_token, undefined, {
    'X-Empresa': b.cuenta.id,
    'X-Empresa-Id': b.cuenta.id,
  });
  assert.equal(respuesta.status, 200);
  assert.deepEqual(
    categoriasListaRespuestaSchema.parse(await respuesta.json()).datos.map((f) => f.id),
    [propia.id],
  );
  for (const metodo of /** @type {const} */ (['GET', 'PATCH', 'DELETE'])) {
    const datos =
      metodo === 'GET'
        ? undefined
        : { version: 1, ...(metodo === 'PATCH' ? { nombre: 'Ajena' } : {}) };
    await error(
      await peticion(metodo, `categorias/${ajena.id}`, a.tokens.access_token, datos),
      404,
      'NO_ENCONTRADO',
    );
  }
  assert.equal((await listar(b.tokens.access_token)).datos[0]?.nombre, ajena.nombre);
});

test('crear o mover rechaza padres ajenos, inexistentes y eliminados sin cambiar el registro', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const categoria = await crear(a.tokens.access_token, 'Categoría que se conserva');
  const eliminada = await crear(a.tokens.access_token, 'Padre eliminado');
  const ajena = await crear(b.tokens.access_token, 'Padre ajeno');
  assert.equal(
    (await peticion('DELETE', `categorias/${eliminada.id}`, a.tokens.access_token, { version: 1 }))
      .status,
    200,
  );
  for (const padre_id of [ajena.id, eliminada.id, '01999999-0000-7000-8000-000000000001']) {
    await error(
      await peticion('POST', 'categorias', a.tokens.access_token, {
        nombre: 'Alta rechazada',
        padre_id,
      }),
      404,
      'NO_ENCONTRADO',
    );
    await error(
      await peticion('PATCH', `categorias/${categoria.id}`, a.tokens.access_token, {
        version: 1,
        padre_id,
      }),
      404,
      'NO_ENCONTRADO',
    );
  }
  const vigente = categoriaProductoSchema.parse(
    await (await peticion('GET', `categorias/${categoria.id}`, a.tokens.access_token)).json(),
  );
  assert.equal(vigente.version, 1);
  assert.equal(vigente.padre_id, null);
});

test('la búsqueda normaliza acentos, tolera un error pequeño y trata SQL y comodines como texto', async () => {
  const { tokens } = await iniciar();
  const jose = await crear(tokens.access_token, 'José');
  const herramientas = await crear(tokens.access_token, 'Herramientas');
  for (const [q, esperado] of [
    ['jose', jose.id],
    ['herramietas', herramientas.id],
  ]) {
    assert.deepEqual(
      (await listar(tokens.access_token, `?q=${q}`)).datos.map((f) => f.id),
      [esperado],
    );
  }
  for (const q of ['%', '_', "' OR 1=1 --"]) {
    assert.deepEqual((await listar(tokens.access_token, `?q=${encodeURIComponent(q)}`)).datos, []);
  }
});

test('el cursor recorre categorías activas sin repeticiones ni saltos', async () => {
  const { tokens } = await iniciar();
  const ids = [];
  for (let indice = 0; indice < 5; indice++)
    ids.push((await crear(tokens.access_token, `Categoría paginada ${indice}`)).id);
  const eliminada = await crear(tokens.access_token, 'No se pagina');
  await peticion('DELETE', `categorias/${eliminada.id}`, tokens.access_token, { version: 1 });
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

test('los cuerpos estrictos rechazan campos del servidor, entradas vacías y versiones inválidas', async () => {
  const { tokens, cuenta } = await iniciar();
  const categoria = await crear(tokens.access_token, 'Validación de entradas');
  for (const datos of [
    {},
    { nombre: ' ' },
    { nombre: 'x'.repeat(201) },
    { nombre: 'Ajena', empresa_id: cuenta.id },
    { nombre: 'Versión falsa', version: 4 },
    { nombre: 'Padre inválido', padre_id: 'incorrecto' },
  ])
    await error(
      await peticion('POST', 'categorias', tokens.access_token, datos),
      400,
      'VALIDACION',
    );
  for (const datos of [
    { version: 1 },
    { nombre: 'Sin versión' },
    { version: 0, nombre: 'Cero' },
    { version: '1', nombre: 'Texto' },
    { version: 1, nombre: null },
    { version: 1, nombre: 'Ajena', empresa_id: cuenta.id },
    { version: 1, nombre: 'Autor falso', creado_por: cuenta.membresia_id },
  ])
    await error(
      await peticion('PATCH', `categorias/${categoria.id}`, tokens.access_token, datos),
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
      await peticion('DELETE', `categorias/${categoria.id}`, tokens.access_token, datos),
      400,
      'VALIDACION',
    );
});

test('las consultas e identificadores estrictos rechazan filtros ajenos y cursores inválidos', async () => {
  const { tokens, cuenta } = await iniciar();
  for (const consulta of [
    'limit=0',
    'limit=51',
    'limit=1.5',
    'limit=2&limit=3',
    'cursor=ajeno',
    `empresa_id=${cuenta.id}`,
    `q=${'x'.repeat(201)}`,
  ])
    await error(
      await peticion('GET', `categorias?${consulta}`, tokens.access_token),
      400,
      'VALIDACION',
    );
  for (const metodo of /** @type {const} */ (['GET', 'PATCH', 'DELETE']))
    await error(
      await peticion(
        metodo,
        'categorias/id-invalido',
        tokens.access_token,
        metodo === 'GET'
          ? undefined
          : { version: 1, ...(metodo === 'PATCH' ? { nombre: 'Cambio' } : {}) },
      ),
      400,
      'VALIDACION',
    );
});

test('el JWT es obligatorio y cerrar sesión revoca la lectura y las escrituras', async () => {
  const { tokens } = await iniciar();
  const categoria = await crear(tokens.access_token, 'Sesión sintética');
  assert.equal((await peticion('GET')).status, 401);
  assert.equal((await peticion('POST', 'categorias', '', { nombre: 'Sin sesión' })).status, 401);
  assert.equal(
    (await post('logout', { refresh_token: tokens.refresh_token }, { 'X-Client': 'native' }))
      .status,
    200,
  );
  assert.equal((await peticion('GET', 'categorias', tokens.access_token)).status, 401);
  assert.equal(
    (
      await peticion('PATCH', `categorias/${categoria.id}`, tokens.access_token, {
        version: 1,
        nombre: 'Revocada',
      })
    ).status,
    401,
  );
});

test('la capacidad del catálogo se evalúa en cada lectura y escritura sin renovar JWT', async () => {
  const { tokens, cuenta } = await iniciar();
  const categoria = await crear(tokens.access_token, 'Capacidad sintética');
  await enEmpresa(cuenta.id, () =>
    cliente.query(
      `INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor)
    SELECT empresa_id,id,'capacidad','crm',0 FROM suscripcion WHERE empresa_id=$1`,
      [cuenta.id],
    ),
  );
  for (const [
    metodo,
    ruta,
    datos,
  ] of /** @type {Array<['GET'|'POST'|'PATCH'|'DELETE',string,unknown]>} */ ([
    ['GET', 'categorias', undefined],
    ['GET', `categorias/${categoria.id}`, undefined],
    ['POST', 'categorias', { nombre: 'Sin módulo' }],
    ['PATCH', `categorias/${categoria.id}`, { version: 1, nombre: 'Sin módulo' }],
    ['DELETE', `categorias/${categoria.id}`, { version: 1 }],
  ]))
    await error(
      await peticion(metodo, ruta, tokens.access_token, datos),
      403,
      'CAPACIDAD_NO_DISPONIBLE',
    );
  await enEmpresa(cuenta.id, () =>
    cliente.query("UPDATE suscripcion_ajuste SET valor=1 WHERE empresa_id=$1 AND clave='crm'", [
      cuenta.id,
    ]),
  );
  assert.equal((await listar(tokens.access_token)).datos.length, 1);
  assert.equal((await crear(tokens.access_token, 'Capacidad restablecida')).version, 1);
});

test('la suscripción vencida permite consulta y bloquea cambios; cancelada impide consulta', async () => {
  const { tokens, cuenta } = await iniciar();
  const categoria = await crear(tokens.access_token, 'Consulta en solo lectura');
  await enEmpresa(cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [cuenta.id]),
  );
  assert.equal((await listar(tokens.access_token)).datos.length, 1);
  assert.equal(
    (await peticion('GET', `categorias/${categoria.id}`, tokens.access_token)).status,
    200,
  );
  for (const [
    metodo,
    ruta,
    datos,
  ] of /** @type {Array<['POST'|'PATCH'|'DELETE',string,unknown]>} */ ([
    ['POST', 'categorias', { nombre: 'Bloqueada' }],
    ['PATCH', `categorias/${categoria.id}`, { version: 1, nombre: 'Bloqueada' }],
    ['DELETE', `categorias/${categoria.id}`, { version: 1 }],
  ]))
    assert.equal((await peticion(metodo, ruta, tokens.access_token, datos)).status, 403);
  await enEmpresa(cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='cancelada' WHERE empresa_id=$1", [cuenta.id]),
  );
  assert.equal((await peticion('GET', 'categorias', tokens.access_token)).status, 403);
  assert.equal(
    (await peticion('GET', `categorias/${categoria.id}`, tokens.access_token)).status,
    403,
  );
});

test('el borrado exige una versión vigente y no admite hijas activas', async () => {
  const { tokens } = await iniciar();
  const raiz = await crear(tokens.access_token, 'Raíz protegida');
  const hija = await crear(tokens.access_token, 'Hija protegida', raiz.id);
  await error(
    await peticion('DELETE', `categorias/${raiz.id}`, tokens.access_token, { version: 1 }),
    409,
    'ESTADO_INVALIDO',
  );
  assert.equal(
    (await peticion('DELETE', `categorias/${hija.id}`, tokens.access_token, { version: 1 })).status,
    200,
  );
  await error(
    await peticion('DELETE', `categorias/${hija.id}`, tokens.access_token, { version: 1 }),
    404,
    'NO_ENCONTRADO',
  );
  assert.equal(
    (
      await peticion('PATCH', `categorias/${raiz.id}`, tokens.access_token, {
        version: 1,
        nombre: 'Raíz actualizada',
      })
    ).status,
    200,
  );
  await error(
    await peticion('DELETE', `categorias/${raiz.id}`, tokens.access_token, { version: 1 }),
    409,
    'VERSION_CONFLICT',
  );
  assert.equal(
    (await peticion('DELETE', `categorias/${raiz.id}`, tokens.access_token, { version: 2 })).status,
    200,
  );
});

test('los productos sin borrado lógico protegen su categoría y los eliminados dejan de bloquearla', async () => {
  const { tokens, cuenta } = await iniciar();
  const categoria = await crear(tokens.access_token, 'Productos sintéticos');
  const producto = await enEmpresa(cuenta.id, async () => {
    const filas = await cliente.query(
      `INSERT INTO producto(empresa_id,nombre,tipo,categoria_id,unidad_id,impuesto_id,
        precio_venta,precio_incluye_iva,controla_inventario)
      SELECT $1,'Producto sintético','producto',$2,u.id,i.id,10,false,false
      FROM unidad_medida u CROSS JOIN impuesto i
      WHERE i.empresa_id IS NULL AND i.clave='iva_16' ORDER BY u.id LIMIT 1 RETURNING id::text`,
      [cuenta.id, categoria.id],
    );
    assert.ok(filas.rows[0]);
    return filas.rows[0].id;
  });
  await error(
    await peticion('DELETE', `categorias/${categoria.id}`, tokens.access_token, { version: 1 }),
    409,
    'ESTADO_INVALIDO',
  );
  await enEmpresa(cuenta.id, () =>
    cliente.query('UPDATE producto SET eliminado_en=now() WHERE id=$1', [producto]),
  );
  assert.equal(
    (await peticion('DELETE', `categorias/${categoria.id}`, tokens.access_token, { version: 1 }))
      .status,
    200,
  );
});

test('la jerarquía rechaza autorreferencia y ciclos profundos y permite cambiar a otra raíz', async () => {
  const { tokens } = await iniciar();
  const raiz = await crear(tokens.access_token, 'Nivel cero');
  let ultima = raiz;
  for (let nivel = 1; nivel <= 8; nivel++)
    ultima = await crear(tokens.access_token, `Nivel ${nivel}`, ultima.id);
  for (const padre_id of [raiz.id, ultima.id])
    await error(
      await peticion('PATCH', `categorias/${raiz.id}`, tokens.access_token, {
        version: 1,
        padre_id,
      }),
      409,
      'ESTADO_INVALIDO',
    );
  const otra = await crear(tokens.access_token, 'Otra raíz');
  const cambio = await peticion('PATCH', `categorias/${raiz.id}`, tokens.access_token, {
    version: 1,
    padre_id: otra.id,
  });
  assert.equal(cambio.status, 200);
  assert.equal(categoriaProductoSchema.parse(await cambio.json()).padre_id, otra.id);
});

test('dos movimientos simultáneos A bajo B y B bajo A nunca forman un ciclo', async () => {
  const { tokens } = await iniciar();
  for (let intento = 0; intento < 4; intento++) {
    const a = await crear(tokens.access_token, `A concurrente ${intento}`);
    const b = await crear(tokens.access_token, `B concurrente ${intento}`);
    const respuestas = await Promise.all([
      peticion('PATCH', `categorias/${a.id}`, tokens.access_token, { version: 1, padre_id: b.id }),
      peticion('PATCH', `categorias/${b.id}`, tokens.access_token, { version: 1, padre_id: a.id }),
    ]);
    assert.deepEqual(respuestas.map((r) => r.status).sort(), [200, 409]);
    const rechazo = respuestas.find((r) => r.status === 409);
    assert.ok(rechazo);
    await error(rechazo, 409, 'ESTADO_INVALIDO');
    const categorias = (await listar(tokens.access_token)).datos;
    const actualA = categorias.find((f) => f.id === a.id);
    const actualB = categorias.find((f) => f.id === b.id);
    assert.ok(actualA && actualB);
    assert.ok(actualA.padre_id !== b.id || actualB.padre_id !== a.id);
  }
});

test('crear una hija mientras se elimina el padre no deja categorías activas bajo padres eliminados', async () => {
  const { tokens, cuenta } = await iniciar();
  for (let intento = 0; intento < 4; intento++) {
    const padre = await crear(tokens.access_token, `Padre en carrera ${intento}`);
    const [baja, alta] = await Promise.all([
      peticion('DELETE', `categorias/${padre.id}`, tokens.access_token, { version: 1 }),
      peticion('POST', 'categorias', tokens.access_token, {
        nombre: `Hija en carrera ${intento}`,
        padre_id: padre.id,
      }),
    ]);
    if (baja.status === 200) await error(alta, 404, 'NO_ENCONTRADO');
    else {
      await error(baja, 409, 'ESTADO_INVALIDO');
      assert.equal(alta.status, 201);
    }
  }
  const invalidas = await enEmpresa(cuenta.id, () =>
    cliente.query(
      `SELECT hija.id FROM categoria_producto hija JOIN categoria_producto padre
    ON padre.empresa_id=hija.empresa_id AND padre.id=hija.padre_id
    WHERE hija.eliminado_en IS NULL AND padre.eliminado_en IS NOT NULL`,
    ),
  );
  assert.deepEqual(invalidas.rows, []);
});

test('dos ediciones de la misma versión confirman una sola y la obsoleta no se sobrescribe', async () => {
  const { tokens } = await iniciar();
  const categoria = await crear(tokens.access_token, 'Versión concurrente');
  const respuestas = await Promise.all(
    ['Primera propuesta', 'Segunda propuesta'].map((nombre) =>
      peticion('PATCH', `categorias/${categoria.id}`, tokens.access_token, { version: 1, nombre }),
    ),
  );
  assert.deepEqual(respuestas.map((r) => r.status).sort(), [200, 409]);
  const ganadora = respuestas.find((r) => r.status === 200);
  const rechazada = respuestas.find((r) => r.status === 409);
  assert.ok(ganadora && rechazada);
  const confirmada = categoriaProductoSchema.parse(await ganadora.json());
  await error(rechazada, 409, 'VERSION_CONFLICT');
  const vigente = categoriaProductoSchema.parse(
    await (await peticion('GET', `categorias/${categoria.id}`, tokens.access_token)).json(),
  );
  assert.equal(vigente.version, 2);
  assert.equal(vigente.nombre, confirmada.nombre);
});

test('las categorías no consumen ni exigen cuota de productos', async () => {
  const { tokens, cuenta } = await iniciar();
  await enEmpresa(cuenta.id, () =>
    cliente.query(
      `INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor)
    SELECT empresa_id,id,'limite','productos',0 FROM suscripcion WHERE empresa_id=$1`,
      [cuenta.id],
    ),
  );
  const categoria = await crear(tokens.access_token, 'Categoría sin cupo de productos');
  assert.equal(categoria.version, 1);
  const uso = await enEmpresa(cuenta.id, () =>
    cliente.query(
      "SELECT valor::text FROM uso_empresa WHERE empresa_id=$1 AND limite_clave='productos' AND periodo='total'",
      [cuenta.id],
    ),
  );
  assert.equal(uso.rows.length, 1);
  assert.equal(Number(uso.rows[0]?.valor), 0);
});

test('OpenAPI documenta CRUD autenticado, consultas, versiones y contratos de categorías', () => {
  /** @type {ReturnType<typeof SwaggerModule.createDocument>} */
  const documento = cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build()),
  );
  for (const [ruta, metodo, estado] of /** @type {const} */ ([
    ['/api/v1/categorias', 'get', '200'],
    ['/api/v1/categorias', 'post', '201'],
    ['/api/v1/categorias/{id}', 'get', '200'],
    ['/api/v1/categorias/{id}', 'patch', '200'],
    ['/api/v1/categorias/{id}', 'delete', '200'],
  ])) {
    const operacion = documento.paths[ruta]?.[metodo];
    assert.ok(operacion);
    assert.ok(operacion.security?.some((s) => Object.hasOwn(s, 'bearer')));
    const respuesta = operacion.responses?.[estado];
    assert.ok(respuesta && 'content' in respuesta);
    const esquema = respuesta.content?.['application/json']?.schema;
    assert.ok(esquema && '$ref' in esquema);
    const nombre = esquema.$ref.split('/').at(-1);
    assert.ok(nombre);
    const contrato = documento.components?.schemas?.[nombre];
    assert.ok(contrato && 'properties' in contrato);
    if (ruta === '/api/v1/categorias' && metodo === 'get') {
      assert.ok(contrato.properties?.['datos']);
      assert.ok(contrato.properties?.['siguiente_cursor']);
      for (const campo of ['limit', 'cursor', 'q'])
        assert.ok(operacion.parameters?.some((p) => 'name' in p && p.name === campo));
    } else {
      for (const campo of ['id', 'nombre', 'padre_id', 'version', 'eliminado_en'])
        assert.ok(contrato.properties?.[campo]);
    }
    if (metodo === 'patch' || metodo === 'delete') {
      const cuerpo = operacion.requestBody;
      assert.ok(cuerpo && 'content' in cuerpo);
      const referencia = cuerpo.content['application/json']?.schema;
      assert.ok(referencia && '$ref' in referencia);
      const nombreEntrada = referencia.$ref.split('/').at(-1);
      assert.ok(nombreEntrada);
      const entrada = documento.components?.schemas?.[nombreEntrada];
      assert.ok(entrada && 'required' in entrada && entrada.required?.includes('version'));
    }
  }
});
