import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { app, cliente, cuentaVerificada, empresaDelCorreo, origen, post } from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import {
  authAccesoRespuestaSchema,
  impuestoSchema,
  impuestoDetalleSchema,
  impuestosListaRespuestaSchema,
  syncBootstrapRespuestaSchema,
  syncPullRespuestaSchema,
} from '../packages/shared/dist/index.js';

const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/node_modules/@nestjs/swagger/dist/index.js')} */
const { SwaggerModule, DocumentBuilder } = requireApi('@nestjs/swagger');
const { cleanupOpenApiDoc } = requireApi('nestjs-zod');
/** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
const { BitacoraService } = requireApi('./dist/common/bitacora.service.js');

/** @param {string} token @param {string} id */
async function detalle(token, id) {
  const respuesta = await peticion('GET', `impuestos/${id}`, token);
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  return impuestoDetalleSchema.parse(await respuesta.json());
}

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

/** @param {Record<string,unknown>} cambios */
function entrada(cambios = {}) {
  return {
    clave: 'iva_16',
    nombre: 'IVA propio sintético',
    tipo: 'IVA',
    tasa: '0.16',
    codigo_sat: '002',
    ...cambios,
  };
}

/**
 * @param {'GET'|'POST'|'PATCH'|'DELETE'} metodo
 * @param {string} ruta
 * @param {string} token
 * @param {unknown} datos
 * @param {Record<string,string>} cabeceras
 */
function peticion(metodo, ruta = 'impuestos', token = '', datos = undefined, cabeceras = {}) {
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

/** @param {string} token @param {unknown} datos @param {Record<string,string>} cabeceras */
async function crear(token, datos = entrada(), cabeceras = {}) {
  const respuesta = await peticion('POST', 'impuestos', token, datos, cabeceras);
  assert.equal(respuesta.status, 201);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  return impuestoSchema.parse(await respuesta.json());
}

/** @param {string} token @param {Record<string,string>} cabeceras */
async function listar(token, cabeceras = {}) {
  const respuesta = await peticion('GET', 'impuestos', token, undefined, cabeceras);
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  return impuestosListaRespuestaSchema.parse(await respuesta.json());
}

/** @param {string} token @param {'bootstrap'|'pull'} ruta */
async function descargar(token, ruta) {
  /** @type {import('../packages/shared/dist/index.js').CambioSync[]} */
  const cambios = [];
  const cursores = new Set();
  let cursor = '';
  for (let indice = 0; indice < 30; indice++) {
    const respuesta = await peticion(
      'GET',
      `sync/${ruta}?${new URLSearchParams({ limit: '2', ...(cursor ? { cursor } : {}) })}`,
      token,
      undefined,
      { 'X-App-Version': '0.0.0' },
    );
    assert.equal(respuesta.status, 200);
    const pagina =
      ruta === 'bootstrap'
        ? syncBootstrapRespuestaSchema.parse(await respuesta.json())
        : syncPullRespuestaSchema.parse(await respuesta.json());
    cambios.push(...pagina.cambios);
    if (!pagina.siguiente_cursor) {
      assert.ok(pagina.cursor);
      return cambios;
    }
    cursor = pagina.siguiente_cursor;
    assert.ok(!cursores.has(cursor));
    cursores.add(cursor);
  }
  throw new Error('La descarga de impuestos no terminó dentro del máximo de páginas sintéticas.');
}

test('el alta propia conserva los siete campos públicos y coexiste con la misma clave global', async () => {
  const { tokens, cuenta } = await iniciar();
  const inicial = await listar(tokens.access_token);
  const global = inicial.datos.find((f) => f.empresa_id === null && f.clave === 'iva_16');
  assert.ok(global);
  const impuesto = await crear(tokens.access_token, {
    clave: 'iva_16',
    nombre: '  IVA de José  ',
    tipo: 'IVA',
    tasa: '0.1600',
  });
  assert.deepEqual(Object.keys(impuesto).sort(), [
    'clave',
    'codigo_sat',
    'empresa_id',
    'id',
    'nombre',
    'tasa',
    'tipo',
  ]);
  assert.equal(impuesto.empresa_id, cuenta.id);
  assert.notEqual(impuesto.id, global.id);
  assert.equal(impuesto.nombre, 'IVA de José');
  assert.equal(impuesto.tasa, '0.1600');
  assert.equal(impuesto.codigo_sat, null);
  const lista = await listar(tokens.access_token);
  assert.equal(lista.datos.length, 5);
  assert.deepEqual(
    lista.datos.find((f) => f.id === global.id),
    global,
  );
  assert.deepEqual(
    lista.datos.find((f) => f.id === impuesto.id),
    impuesto,
  );
});

test('IVA acepta sus tres tasas y exento nulo; IEPS conserva los extremos decimales permitidos', async () => {
  const iva = await iniciar();
  for (const [clave, tasa, esperada] of [
    ['iva_16', '0.16', '0.1600'],
    ['iva_8', '0.08', '0.0800'],
    ['iva_0', '0', '0.0000'],
    ['exento', null, null],
  ]) {
    const impuesto = await crear(iva.tokens.access_token, entrada({ clave, tasa }));
    assert.equal(impuesto.tasa, esperada);
    assert.equal(impuesto.tipo, 'IVA');
  }
  const ieps = await iniciar();
  for (const [clave, tasa, esperada] of [
    ['iva_16', '1', '1.0000'],
    ['iva_8', '0.0000', '0.0000'],
    ['exento', null, null],
  ]) {
    const impuesto = await crear(
      ieps.tokens.access_token,
      entrada({ clave, tipo: 'IEPS', tasa, codigo_sat: null }),
    );
    assert.equal(impuesto.tasa, esperada);
    assert.equal(impuesto.tipo, 'IEPS');
    assert.equal(impuesto.codigo_sat, null);
  }
});

for (const rol of /** @type {const} */ (['dueno', 'vendedor', 'caja_almacen', 'contador'])) {
  test(`el rol ${rol} requiere inventario.mover para dar de alta impuestos`, async () => {
    const { tokens, cuenta } = await iniciar(rol);
    assert.equal((await listar(tokens.access_token)).datos.length, 4);
    const respuesta = await peticion('POST', 'impuestos', tokens.access_token, entrada());
    if (rol === 'dueno' || rol === 'caja_almacen') {
      assert.equal(respuesta.status, 201);
      assert.equal(impuestoSchema.parse(await respuesta.json()).empresa_id, cuenta.id);
    } else {
      await error(respuesta, 403, 'SIN_PERMISO');
      assert.equal((await listar(tokens.access_token)).datos.length, 4);
    }
  });
}

test('repetir una clave con tasa equivalente devuelve conflicto y no sobrescribe el impuesto', async () => {
  const { tokens } = await iniciar();
  const impuesto = await crear(tokens.access_token, entrada({ tasa: '0.16' }));
  for (const datos of [
    entrada({ nombre: 'Nombre que no se confirma', tasa: '0.1600' }),
    entrada({ tipo: 'IEPS', tasa: '0.5' }),
  ])
    await error(
      await peticion('POST', 'impuestos', tokens.access_token, datos),
      409,
      'ESTADO_INVALIDO',
    );
  const propios = (await listar(tokens.access_token)).datos.filter((f) => f.empresa_id !== null);
  assert.deepEqual(propios, [impuesto]);
});

test('dos altas simultáneas con la misma clave confirman una sola sin errores internos', async () => {
  const { tokens } = await iniciar();
  const respuestas = await Promise.all([
    peticion(
      'POST',
      'impuestos',
      tokens.access_token,
      entrada({ nombre: 'Primera propuesta', tasa: '0.16' }),
    ),
    peticion(
      'POST',
      'impuestos',
      tokens.access_token,
      entrada({ nombre: 'Segunda propuesta', tasa: '0.1600' }),
    ),
  ]);
  assert.deepEqual(respuestas.map((r) => r.status).sort(), [201, 409]);
  const ganadora = respuestas.find((r) => r.status === 201);
  const rechazo = respuestas.find((r) => r.status === 409);
  assert.ok(ganadora && rechazo);
  const confirmada = impuestoSchema.parse(await ganadora.json());
  await error(rechazo, 409, 'ESTADO_INVALIDO');
  assert.deepEqual(
    (await listar(tokens.access_token)).datos.filter((f) => f.empresa_id !== null),
    [confirmada],
  );
});

test('la entrada estricta rechaza campos de servidor y tipos o longitudes inválidas', async () => {
  const { tokens, cuenta } = await iniciar();
  for (const datos of [
    {},
    entrada({ empresa_id: cuenta.id }),
    entrada({ id: cuenta.id }),
    entrada({ version: 1 }),
    entrada({ eliminado_en: null }),
    entrada({ creado_por: cuenta.membresia_id }),
    entrada({ nombre: ' ' }),
    entrada({ nombre: 'x'.repeat(201) }),
    entrada({ tipo: 'ISR' }),
    entrada({ clave: 'otro' }),
    entrada({ tasa: 0.16 }),
    entrada({ codigo_sat: '' }),
    entrada({ codigo_sat: 'x'.repeat(11) }),
    entrada({ tasa: undefined }),
    entrada({ nombre: undefined }),
  ])
    await error(await peticion('POST', 'impuestos', tokens.access_token, datos), 400, 'VALIDACION');
  assert.equal((await listar(tokens.access_token)).datos.length, 4);
});

test('las tasas incompatibles, negativas o superiores a uno no alcanzan la base de datos', async () => {
  const { tokens } = await iniciar();
  for (const datos of [
    entrada({ tasa: '0.08' }),
    entrada({ clave: 'iva_8', tasa: '0.16' }),
    entrada({ clave: 'iva_0', tasa: '0.01' }),
    entrada({ tasa: null }),
    entrada({ clave: 'exento', tasa: '0' }),
    entrada({ clave: 'exento', tipo: 'IEPS', tasa: '0.1' }),
    entrada({ tipo: 'IEPS', tasa: '-0.01' }),
    entrada({ tipo: 'IEPS', tasa: '1.0001' }),
    entrada({ tipo: 'IEPS', tasa: '0.00001' }),
    entrada({ tipo: 'IEPS', tasa: '1e-2' }),
  ])
    await error(await peticion('POST', 'impuestos', tokens.access_token, datos), 400, 'VALIDACION');
  assert.equal((await listar(tokens.access_token)).datos.length, 4);
});

test('dar de alta exige JWT vigente y el cierre de sesión revoca el acceso', async () => {
  const { tokens } = await iniciar();
  assert.equal((await peticion('POST', 'impuestos', '', entrada())).status, 401);
  assert.equal(
    (await post('logout', { refresh_token: tokens.refresh_token }, { 'X-Client': 'native' }))
      .status,
    200,
  );
  assert.equal((await peticion('POST', 'impuestos', tokens.access_token, entrada())).status, 401);
});

test('un rol privado sin permisos retira el alta sin renovar JWT y conserva el catálogo', async () => {
  const { tokens, cuenta } = await iniciar();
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
    await error(
      await peticion('POST', 'impuestos', tokens.access_token, entrada()),
      403,
      'SIN_PERMISO',
    );
    await error(await peticion('GET', 'impuestos', tokens.access_token), 403, 'SIN_PERMISO');
  } finally {
    await enEmpresa(cuenta.id, async () => {
      await cliente.query(
        `UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave='dueno') WHERE id=$1`,
        [cuenta.membresia_id],
      );
      await cliente.query('DELETE FROM rol WHERE empresa_id=$1', [cuenta.id]);
    });
  }
  assert.equal((await listar(tokens.access_token)).datos.length, 4);
});

test('desactivar el único módulo bloquea el alta y restablecerlo recupera acceso sin nuevo JWT', async () => {
  const { tokens, cuenta } = await iniciar();
  await enEmpresa(cuenta.id, () =>
    cliente.query(
      `INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor)
    SELECT empresa_id,id,'capacidad','crm',0 FROM suscripcion WHERE empresa_id=$1`,
      [cuenta.id],
    ),
  );
  await error(
    await peticion('POST', 'impuestos', tokens.access_token, entrada()),
    403,
    'CAPACIDAD_NO_DISPONIBLE',
  );
  await enEmpresa(cuenta.id, () =>
    cliente.query("UPDATE suscripcion_ajuste SET valor=1 WHERE empresa_id=$1 AND clave='crm'", [
      cuenta.id,
    ]),
  );
  assert.equal((await crear(tokens.access_token)).empresa_id, cuenta.id);
});

test('las suscripciones vencida y cancelada impiden altas y vencida conserva lectura', async () => {
  const { tokens, cuenta } = await iniciar();
  for (const estado of ['vencida', 'cancelada']) {
    await enEmpresa(cuenta.id, () =>
      cliente.query('UPDATE suscripcion SET estado=$2 WHERE empresa_id=$1', [cuenta.id, estado]),
    );
    assert.equal((await peticion('POST', 'impuestos', tokens.access_token, entrada())).status, 403);
    assert.equal(
      (await peticion('GET', 'impuestos', tokens.access_token)).status,
      estado === 'vencida' ? 200 : 403,
    );
  }
});

test('GET, RLS y las descargas incorporan el impuesto propio y excluyen el ajeno', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const propio = await crear(a.tokens.access_token, entrada({ nombre: 'Impuesto de empresa A' }), {
    'X-Empresa': b.cuenta.id,
    'X-Empresa-Id': b.cuenta.id,
  });
  assert.equal(propio.empresa_id, a.cuenta.id);
  const ajeno = await crear(b.tokens.access_token, entrada({ nombre: 'Impuesto de empresa B' }));
  const lista = await listar(a.tokens.access_token, {
    'X-Empresa': b.cuenta.id,
    'X-Empresa-Id': b.cuenta.id,
  });
  assert.ok(lista.datos.some((f) => f.id === propio.id));
  assert.ok(!lista.datos.some((f) => f.id === ajeno.id));
  const visibles = await enEmpresa(a.cuenta.id, () =>
    cliente.query('SELECT id::text FROM impuesto WHERE id=ANY($1::uuid[]) ORDER BY id', [
      [propio.id, ajeno.id],
    ]),
  );
  assert.deepEqual(visibles.rows, [{ id: propio.id }]);
  for (const ruta of /** @type {const} */ (['bootstrap', 'pull'])) {
    const cambios = await descargar(a.tokens.access_token, ruta);
    const impuestos = cambios
      .filter((f) => f.entidad === 'impuesto')
      .map((f) => impuestoSchema.parse(f.datos));
    assert.equal(impuestos.length, 5);
    assert.deepEqual(
      impuestos.find((f) => f.id === propio.id),
      propio,
    );
    assert.ok(!impuestos.some((f) => f.id === ajeno.id));
    assert.ok(impuestos.every((f) => f.empresa_id === null || f.empresa_id === a.cuenta.id));
  }
  assert.deepEqual(
    (await listar(b.tokens.access_token)).datos.filter((f) => f.empresa_id !== null),
    [ajeno],
  );
});

test('las filas globales permanecen intactas y sus mutaciones responden como un recurso no editable', async () => {
  const { tokens } = await iniciar();
  const inicial = (await listar(tokens.access_token)).datos;
  const propio = await crear(tokens.access_token);
  const global = inicial[0];
  assert.ok(global);
  for (const metodo of /** @type {const} */ (['PATCH', 'DELETE']))
    assert.equal(
      (
        await peticion(metodo, `impuestos/${global.id}`, tokens.access_token, {
          version: 1,
          ...(metodo === 'PATCH' ? { nombre: 'Cambio prohibido' } : {}),
        })
      ).status,
      404,
    );
  const despues = (await listar(tokens.access_token)).datos;
  assert.deepEqual(
    despues.filter((f) => f.empresa_id === null),
    inicial,
  );
  assert.deepEqual(
    despues.find((f) => f.id === propio.id),
    propio,
  );
});

test('la auditoría identifica el alta sin copiar el cuerpo y una falla revierte impuesto y evento', async () => {
  const { tokens, cuenta } = await iniciar();
  const nombre = 'Nombre sintético reservado al impuesto';
  const respuesta = await peticion('POST', 'impuestos', tokens.access_token, entrada({ nombre }));
  assert.equal(respuesta.status, 201);
  const propio = impuestoSchema.parse(await respuesta.json());
  await error(
    await peticion('POST', 'impuestos', tokens.access_token, entrada()),
    409,
    'ESTADO_INVALIDO',
  );
  const bitacora = app.get(BitacoraService);
  const registrar = bitacora.registrar;
  bitacora.registrar = () => {
    throw new Error('Falla sintética al auditar el impuesto.');
  };
  try {
    const fallida = await peticion(
      'POST',
      'impuestos',
      tokens.access_token,
      entrada({
        clave: 'iva_8',
        tasa: '0.08',
        nombre: 'Impuesto que no debe confirmarse',
      }),
    );
    assert.equal(fallida.status, 500);
  } finally {
    bitacora.registrar = registrar;
  }
  const propios = (await listar(tokens.access_token)).datos.filter((f) => f.empresa_id !== null);
  assert.deepEqual(propios, [propio]);
  const eventos = await enEmpresa(cuenta.id, () =>
    cliente.query(
      `SELECT accion,entidad_id,usuario_id,creado_por,cambios,ip_truncada,request_id
    FROM bitacora_auditoria WHERE empresa_id=$1 AND entidad_tipo='impuesto' ORDER BY id`,
      [cuenta.id],
    ),
  );
  assert.equal(eventos.rows.length, 1);
  const evento = eventos.rows[0];
  assert.ok(evento);
  assert.equal(evento.accion, 'crear');
  assert.equal(evento.entidad_id, propio.id);
  assert.equal(evento.usuario_id, cuenta.usuario_id);
  assert.equal(evento.creado_por, cuenta.membresia_id);
  assert.equal(evento.cambios, null);
  assert.equal(evento.ip_truncada, '127.0.0.0/24');
  assert.equal(evento.request_id, respuesta.headers.get('x-request-id'));
  const serializados = JSON.stringify(eventos.rows);
  for (const texto of [nombre, 'nombre', 'tasa', 'codigo_sat', 'Impuesto que no debe confirmarse'])
    assert.ok(!serializados.includes(texto));
});

test('OpenAPI documenta el alta autenticada con cuerpo estricto y los siete campos de respuesta', () => {
  /** @type {ReturnType<typeof SwaggerModule.createDocument>} */
  const documento = cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build()),
  );
  const operacion = documento.paths['/api/v1/impuestos']?.post;
  assert.ok(operacion);
  assert.ok(operacion.security?.some((s) => Object.hasOwn(s, 'bearer')));
  const cuerpo = operacion.requestBody;
  assert.ok(cuerpo && 'content' in cuerpo);
  const referenciaEntrada = cuerpo.content['application/json']?.schema;
  assert.ok(referenciaEntrada && '$ref' in referenciaEntrada);
  const nombreEntrada = referenciaEntrada.$ref.split('/').at(-1);
  assert.ok(nombreEntrada);
  const entrada = documento.components?.schemas?.[nombreEntrada];
  assert.ok(entrada && 'properties' in entrada);
  assert.equal(entrada.additionalProperties, false);
  for (const campo of ['clave', 'nombre', 'tipo', 'tasa'])
    assert.ok(entrada.required?.includes(campo));
  assert.ok(!entrada.required?.includes('codigo_sat'));
  for (const campo of ['empresa_id', 'id', 'version', 'eliminado_en'])
    assert.ok(!entrada.properties?.[campo]);
  const respuesta = operacion.responses?.['201'];
  assert.ok(respuesta && 'content' in respuesta);
  const referenciaSalida = respuesta.content?.['application/json']?.schema;
  assert.ok(referenciaSalida && '$ref' in referenciaSalida);
  const nombreSalida = referenciaSalida.$ref.split('/').at(-1);
  assert.ok(nombreSalida);
  const salida = documento.components?.schemas?.[nombreSalida];
  assert.ok(salida && 'properties' in salida);
  assert.deepEqual(Object.keys(salida.properties ?? {}).sort(), [
    'clave',
    'codigo_sat',
    'empresa_id',
    'id',
    'nombre',
    'tasa',
    'tipo',
  ]);
});

test('detalle, edición y retirada conservan autoría, versiones y el borrado físico pendiente del migrador', async () => {
  const { tokens, cuenta } = await iniciar();
  const propio = await crear(tokens.access_token);
  const inicial = await detalle(tokens.access_token, propio.id);
  assert.equal(inicial.version, 1);
  assert.equal(inicial.creado_por, cuenta.membresia_id);
  const cambio = await peticion('PATCH', `impuestos/${propio.id}`, tokens.access_token, {
    version: 1,
    nombre: '  IVA editado  ',
    codigo_sat: null,
  });
  assert.equal(cambio.status, 200);
  const editado = impuestoDetalleSchema.parse(await cambio.json());
  assert.equal(editado.nombre, 'IVA editado');
  assert.equal(editado.version, 2);
  assert.equal(editado.actualizado_por, cuenta.membresia_id);
  assert.equal(editado.codigo_sat, null);
  await error(
    await peticion('PATCH', `impuestos/${propio.id}`, tokens.access_token, {
      version: 1,
      nombre: 'Obsoleto',
    }),
    409,
    'VERSION_CONFLICT',
  );
  await error(
    await peticion('DELETE', `impuestos/${propio.id}`, tokens.access_token, { version: 1 }),
    409,
    'VERSION_CONFLICT',
  );
  const retiro = await peticion('DELETE', `impuestos/${propio.id}`, tokens.access_token, {
    version: 2,
  });
  assert.equal(retiro.status, 200);
  const retirado = impuestoDetalleSchema.parse(await retiro.json());
  assert.equal(retirado.version, 3);
  assert.ok(retirado.eliminado_en);
  for (const metodo of /** @type {const} */ (['GET', 'PATCH', 'DELETE']))
    await error(
      await peticion(
        metodo,
        `impuestos/${propio.id}`,
        tokens.access_token,
        metodo === 'GET'
          ? undefined
          : { version: 3, ...(metodo === 'PATCH' ? { nombre: 'Retirado' } : {}) },
      ),
      404,
      'NO_ENCONTRADO',
    );
  assert.equal(
    (await listar(tokens.access_token)).datos.some((f) => f.id === propio.id),
    false,
  );
  await error(
    await peticion('POST', 'impuestos', tokens.access_token, entrada()),
    409,
    'ESTADO_INVALIDO',
  );
  const evidencia = await enEmpresa(cuenta.id, () =>
    cliente.query('SELECT version,eliminado_en IS NOT NULL AS retirado FROM impuesto WHERE id=$1', [
      propio.id,
    ]),
  );
  assert.deepEqual(evidencia.rows, [{ version: 3, retirado: true }]);
});

for (const rol of /** @type {const} */ (['dueno', 'vendedor', 'caja_almacen', 'contador'])) {
  test(`el rol ${rol} consulta detalle y solo modifica impuestos con inventario.mover`, async () => {
    const { tokens, cuenta } = await iniciar(rol);
    const fila = await enEmpresa(cuenta.id, () =>
      cliente.query(
        `INSERT INTO impuesto(empresa_id,clave,nombre,tipo,tasa) VALUES($1,'iva_16','IVA por rol','IVA',0.16) RETURNING id`,
        [cuenta.id],
      ),
    );
    const id = String(fila.rows[0].id);
    assert.equal((await detalle(tokens.access_token, id)).version, 1);
    const autorizado = rol === 'dueno' || rol === 'caja_almacen';
    const cambio = await peticion('PATCH', `impuestos/${id}`, tokens.access_token, {
      version: 1,
      nombre: 'Cambio por rol',
    });
    const baja = await peticion('DELETE', `impuestos/${id}`, tokens.access_token, {
      version: autorizado ? 2 : 1,
    });
    if (autorizado) {
      assert.equal(cambio.status, 200);
      assert.equal(baja.status, 200);
    } else for (const respuesta of [cambio, baja]) await error(respuesta, 403, 'SIN_PERMISO');
  });
}

test('detalle y mutaciones no revelan ni modifican impuestos de otra empresa', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const ajeno = await crear(b.tokens.access_token);
  for (const metodo of /** @type {const} */ (['GET', 'PATCH', 'DELETE']))
    await error(
      await peticion(
        metodo,
        `impuestos/${ajeno.id}`,
        a.tokens.access_token,
        metodo === 'GET'
          ? undefined
          : { version: 1, ...(metodo === 'PATCH' ? { nombre: 'Ajeno' } : {}) },
        { 'X-Empresa': b.cuenta.id },
      ),
      404,
      'NO_ENCONTRADO',
    );
  assert.equal((await detalle(b.tokens.access_token, ajeno.id)).version, 1);
});

test('edición y retirada validan estructura y la combinación final de clave, tipo y tasa', async () => {
  const { tokens } = await iniciar();
  const propio = await crear(tokens.access_token);
  for (const datos of [
    { version: 1 },
    { nombre: 'Sin versión' },
    { version: '1', nombre: 'Texto' },
    { version: 1, nombre: 'Falso', empresa_id: propio.empresa_id },
    { version: 1, tasa: '0.08' },
    { version: 1, clave: 'exento' },
    { version: 1, tipo: 'IEPS', tasa: '1.0001' },
    { version: 1, tasa: 0.16 },
  ])
    await error(
      await peticion('PATCH', `impuestos/${propio.id}`, tokens.access_token, datos),
      400,
      'VALIDACION',
    );
  for (const datos of [
    undefined,
    {},
    { version: 0 },
    { version: '1' },
    { version: 1, eliminado_en: null },
  ])
    await error(
      await peticion('DELETE', `impuestos/${propio.id}`, tokens.access_token, datos),
      400,
      'VALIDACION',
    );
  for (const metodo of /** @type {const} */ (['GET', 'PATCH', 'DELETE']))
    await error(
      await peticion(
        metodo,
        'impuestos/incorrecto',
        tokens.access_token,
        metodo === 'GET'
          ? undefined
          : { version: 1, ...(metodo === 'PATCH' ? { nombre: 'Cambio' } : {}) },
      ),
      400,
      'VALIDACION',
    );
  const cambio = await peticion('PATCH', `impuestos/${propio.id}`, tokens.access_token, {
    version: 1,
    clave: 'exento',
    tasa: null,
  });
  assert.equal(cambio.status, 200);
  const final = impuestoDetalleSchema.parse(await cambio.json());
  assert.equal(final.clave, 'exento');
  assert.equal(final.tasa, null);
  assert.equal(final.version, 2);
});

test('dos ediciones simultáneas de la misma versión confirman una sola propuesta', async () => {
  const { tokens } = await iniciar();
  const propio = await crear(tokens.access_token);
  const respuestas = await Promise.all(
    ['Primera', 'Segunda'].map((nombre) =>
      peticion('PATCH', `impuestos/${propio.id}`, tokens.access_token, { version: 1, nombre }),
    ),
  );
  assert.deepEqual(respuestas.map((r) => r.status).sort(), [200, 409]);
  const rechazada = respuestas.find((r) => r.status === 409);
  const ganadora = respuestas.find((r) => r.status === 200);
  assert.ok(rechazada && ganadora);
  await error(rechazada, 409, 'VERSION_CONFLICT');
  assert.deepEqual(
    await detalle(tokens.access_token, propio.id),
    impuestoDetalleSchema.parse(await ganadora.json()),
  );
});

test('crear y cambiar a la misma clave en paralelo no duplica ni sobrescribe impuestos', async () => {
  const { tokens } = await iniciar();
  const propio = await crear(tokens.access_token);
  const respuestas = await Promise.all([
    peticion('PATCH', `impuestos/${propio.id}`, tokens.access_token, {
      version: 1,
      clave: 'iva_0',
      tasa: '0',
    }),
    peticion(
      'POST',
      'impuestos',
      tokens.access_token,
      entrada({ clave: 'iva_0', tasa: '0', nombre: 'Alta concurrente' }),
    ),
  ]);
  assert.equal(respuestas.filter((r) => r.ok).length, 1);
  const rechazo = respuestas.find((r) => !r.ok);
  assert.ok(rechazo);
  await error(rechazo, 409, 'ESTADO_INVALIDO');
  assert.equal(
    (await listar(tokens.access_token)).datos.filter(
      (f) => f.empresa_id !== null && f.clave === 'iva_0',
    ).length,
    1,
  );
});

test('retirar un impuesto en uso exige reasignar productos y conserva referencias históricas', async () => {
  const { tokens, cuenta } = await iniciar();
  const propio = await crear(tokens.access_token);
  const filas = await enEmpresa(cuenta.id, () =>
    cliente.query(
      `INSERT INTO producto(empresa_id,nombre,tipo,unidad_id,impuesto_id,precio_venta,precio_incluye_iva,controla_inventario)
    SELECT $1,'Producto sintético','producto',u.id,$2,10,false,false FROM unidad_medida u ORDER BY u.id LIMIT 1 RETURNING id`,
      [cuenta.id, propio.id],
    ),
  );
  await error(
    await peticion('DELETE', `impuestos/${propio.id}`, tokens.access_token, { version: 1 }),
    409,
    'ESTADO_INVALIDO',
  );
  assert.equal((await detalle(tokens.access_token, propio.id)).version, 1);
  await enEmpresa(cuenta.id, () =>
    cliente.query('UPDATE producto SET eliminado_en=clock_timestamp() WHERE id=$1', [
      filas.rows[0].id,
    ]),
  );
  assert.equal(
    (await peticion('DELETE', `impuestos/${propio.id}`, tokens.access_token, { version: 1 }))
      .status,
    200,
  );
  const referencias = await enEmpresa(cuenta.id, () =>
    cliente.query('SELECT impuesto_id::text FROM producto WHERE id=$1', [filas.rows[0].id]),
  );
  assert.deepEqual(referencias.rows, [{ impuesto_id: propio.id }]);
});

test('sync incorpora ediciones y retiradas de impuestos hechas por REST con versión oficial', async () => {
  const { tokens } = await iniciar();
  const propio = await crear(tokens.access_token);
  assert.equal(
    (
      await peticion('PATCH', `impuestos/${propio.id}`, tokens.access_token, {
        version: 1,
        nombre: 'Edición para sync',
      })
    ).status,
    200,
  );
  const cambios = await descargar(tokens.access_token, 'pull');
  const edicion = cambios.find((c) => c.id === propio.id);
  assert.equal(edicion?.version, 2);
  assert.equal(impuestoSchema.parse(edicion?.datos).nombre, 'Edición para sync');
  assert.equal(
    (await peticion('DELETE', `impuestos/${propio.id}`, tokens.access_token, { version: 2 }))
      .status,
    200,
  );
  assert.deepEqual(
    (await descargar(tokens.access_token, 'pull')).find((c) => c.id === propio.id),
    { entidad: 'impuesto', accion: 'delete', id: propio.id, version: 3, datos: null },
  );
  assert.equal(
    (await descargar(tokens.access_token, 'bootstrap')).some((c) => c.id === propio.id),
    false,
  );
});

test('la auditoría de edición y retirada es atómica y no conserva los campos del impuesto', async () => {
  const { tokens, cuenta } = await iniciar();
  const propio = await crear(tokens.access_token);
  const bitacora = app.get(BitacoraService);
  const registrar = bitacora.registrar;
  bitacora.registrar = () => {
    throw new Error('Falla sintética de auditoría.');
  };
  try {
    assert.equal(
      (
        await peticion('PATCH', `impuestos/${propio.id}`, tokens.access_token, {
          version: 1,
          nombre: 'Cambio no confirmado',
        })
      ).status,
      500,
    );
    assert.equal(
      (await peticion('DELETE', `impuestos/${propio.id}`, tokens.access_token, { version: 1 }))
        .status,
      500,
    );
  } finally {
    bitacora.registrar = registrar;
  }
  assert.equal((await detalle(tokens.access_token, propio.id)).version, 1);
  assert.equal(
    (
      await peticion('PATCH', `impuestos/${propio.id}`, tokens.access_token, {
        version: 1,
        nombre: 'Cambio confirmado',
      })
    ).status,
    200,
  );
  assert.equal(
    (await peticion('DELETE', `impuestos/${propio.id}`, tokens.access_token, { version: 2 }))
      .status,
    200,
  );
  const eventos = await enEmpresa(cuenta.id, () =>
    cliente.query(
      `SELECT accion,entidad_id,cambios FROM bitacora_auditoria WHERE empresa_id=$1 AND entidad_tipo='impuesto' ORDER BY id`,
      [cuenta.id],
    ),
  );
  assert.deepEqual(
    eventos.rows.map((f) => f.accion),
    ['crear', 'actualizar', 'eliminar'],
  );
  for (const evento of eventos.rows) {
    assert.equal(evento.entidad_id, propio.id);
    assert.equal(evento.cambios, null);
  }
});

test('OpenAPI publica el detalle y las mutaciones con versión obligatoria', () => {
  /** @type {ReturnType<typeof SwaggerModule.createDocument>} */
  const documento = cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build()),
  );
  for (const metodo of /** @type {const} */ (['get', 'patch', 'delete'])) {
    const operacion = documento.paths['/api/v1/impuestos/{id}']?.[metodo];
    assert.ok(operacion);
    assert.ok(operacion.security?.some((s) => Object.hasOwn(s, 'bearer')));
    const respuesta = operacion.responses?.['200'];
    assert.ok(respuesta && 'content' in respuesta);
    if (metodo === 'get') continue;
    const cuerpo = operacion.requestBody;
    assert.ok(cuerpo && 'content' in cuerpo);
    const ref = cuerpo.content['application/json']?.schema;
    assert.ok(ref && '$ref' in ref);
    const nombre = ref.$ref.split('/').at(-1);
    assert.ok(nombre);
    const esquema = documento.components?.schemas?.[nombre];
    assert.ok(esquema && 'required' in esquema);
    assert.ok(esquema.required?.includes('version'));
  }
});

test('detalle y mutaciones respetan suscripción, capacidad y sesión revocada en cada solicitud', async () => {
  const { tokens, cuenta } = await iniciar();
  const propio = await crear(tokens.access_token);
  for (const estado of ['vencida', 'cancelada']) {
    await enEmpresa(cuenta.id, () =>
      cliente.query('UPDATE suscripcion SET estado=$2 WHERE empresa_id=$1', [cuenta.id, estado]),
    );
    assert.equal(
      (await peticion('GET', `impuestos/${propio.id}`, tokens.access_token)).status,
      estado === 'vencida' ? 200 : 403,
    );
    for (const metodo of /** @type {const} */ (['PATCH', 'DELETE']))
      await error(
        await peticion(metodo, `impuestos/${propio.id}`, tokens.access_token, {
          version: 1,
          ...(metodo === 'PATCH' ? { nombre: 'Sin escritura' } : {}),
        }),
        403,
        'SIN_PERMISO',
      );
  }
  await enEmpresa(cuenta.id, async () => {
    await cliente.query("UPDATE suscripcion SET estado='activa' WHERE empresa_id=$1", [cuenta.id]);
    await cliente.query(
      `INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor) SELECT empresa_id,id,'capacidad','crm',0 FROM suscripcion WHERE empresa_id=$1`,
      [cuenta.id],
    );
  });
  for (const metodo of /** @type {const} */ (['GET', 'PATCH', 'DELETE']))
    await error(
      await peticion(
        metodo,
        `impuestos/${propio.id}`,
        tokens.access_token,
        metodo === 'GET'
          ? undefined
          : { version: 1, ...(metodo === 'PATCH' ? { nombre: 'Sin módulo' } : {}) },
      ),
      403,
      'CAPACIDAD_NO_DISPONIBLE',
    );
  assert.equal(
    (await post('logout', { refresh_token: tokens.refresh_token }, { 'X-Client': 'native' }))
      .status,
    200,
  );
  for (const metodo of /** @type {const} */ (['GET', 'PATCH', 'DELETE']))
    await error(
      await peticion(
        metodo,
        `impuestos/${propio.id}`,
        tokens.access_token,
        metodo === 'GET'
          ? undefined
          : { version: 1, ...(metodo === 'PATCH' ? { nombre: 'Sin sesión' } : {}) },
      ),
      401,
      'NO_AUTENTICADO',
    );
});

test('editar a la clave de un impuesto retirado conserva la reserva y no consume la versión', async () => {
  const { tokens } = await iniciar();
  const propio = await crear(tokens.access_token);
  const otro = await crear(tokens.access_token, entrada({ clave: 'iva_8', tasa: '0.08' }));
  assert.equal(
    (await peticion('DELETE', `impuestos/${otro.id}`, tokens.access_token, { version: 1 })).status,
    200,
  );
  await error(
    await peticion('PATCH', `impuestos/${propio.id}`, tokens.access_token, {
      version: 1,
      clave: 'iva_8',
      tasa: '0.08',
    }),
    409,
    'ESTADO_INVALIDO',
  );
  const vigente = await detalle(tokens.access_token, propio.id);
  assert.equal(vigente.version, 1);
  assert.equal(vigente.clave, 'iva_16');
});
