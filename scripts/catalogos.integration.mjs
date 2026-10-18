import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { app, cliente, cuentaVerificada, empresaDelCorreo, origen, post } from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import {
  impuestosListaRespuestaSchema,
  unidadesListaRespuestaSchema,
} from '../packages/shared/dist/index.js';

const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/node_modules/@nestjs/swagger/dist/index.js')} */
const { SwaggerModule, DocumentBuilder } = requireApi('@nestjs/swagger');
const { cleanupOpenApiDoc } = requireApi('nestjs-zod');

/** @param {string} empresa @param {() => Promise<void>} accion */
async function enEmpresa(empresa, accion) {
  await cliente.query('BEGIN');
  try {
    await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [empresa]);
    await accion();
    await cliente.query('COMMIT');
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
  return { cuenta, tokens: await respuesta.json() };
}

/** @param {string} ruta @param {string} token @param {Record<string,string>} cabeceras */
function get(ruta, token = '', cabeceras = {}) {
  return fetch(`${origen.replace(/\/auth$/, '')}/${ruta}`, {
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...cabeceras },
  });
}

/** @param {string} empresa @param {string} nombre */
async function crearImpuesto(empresa, nombre) {
  let id = '';
  await enEmpresa(empresa, async () => {
    const filas = await cliente.query(
      `INSERT INTO impuesto(empresa_id,clave,nombre,tipo,tasa,codigo_sat)
      VALUES($1,'iva_16',$2,'IVA',0.16,'002') RETURNING id::text`,
      [empresa, nombre],
    );
    id = filas.rows[0].id;
  });
  return id;
}

for (const rol of /** @type {const} */ (['dueno', 'vendedor', 'caja_almacen', 'contador'])) {
  test(`el rol ${rol} consulta unidades e impuestos con contratos públicos y sin caché HTTP`, async () => {
    const { tokens } = await iniciar(rol);
    const unidades = await get('unidades', tokens.access_token);
    const impuestos = await get('impuestos', tokens.access_token);
    assert.equal(unidades.status, 200);
    assert.equal(impuestos.status, 200);
    assert.equal(unidades.headers.get('cache-control'), 'no-store');
    assert.equal(impuestos.headers.get('cache-control'), 'no-store');
    const listaUnidades = unidadesListaRespuestaSchema.parse(await unidades.json());
    const listaImpuestos = impuestosListaRespuestaSchema.parse(await impuestos.json());
    assert.equal(listaUnidades.datos.length, 6);
    assert.equal(listaImpuestos.datos.length, 4);
    assert.equal(listaUnidades.siguiente_cursor, null);
    assert.ok(listaImpuestos.datos.every((f) => f.empresa_id === null));
  });
}

test('el cursor recorre las seis unidades sin repetir ni saltar filas', async () => {
  const { tokens } = await iniciar();
  const completa = unidadesListaRespuestaSchema.parse(
    await (await get('unidades', tokens.access_token)).json(),
  );
  let cursor = '';
  const ids = [];
  do {
    const respuesta = await get(
      `unidades?limit=2${cursor ? `&cursor=${cursor}` : ''}`,
      tokens.access_token,
    );
    assert.equal(respuesta.status, 200);
    const pagina = unidadesListaRespuestaSchema.parse(await respuesta.json());
    assert.equal(pagina.datos.length, 2);
    ids.push(...pagina.datos.map((f) => f.id));
    cursor = pagina.siguiente_cursor ?? '';
    assert.ok(ids.length <= 6);
  } while (cursor);
  assert.deepEqual(
    ids,
    completa.datos.map((f) => f.id),
  );
  assert.equal(new Set(ids).size, 6);
});

test('impuestos pagina globales y propios sin incorporar los de otra empresa', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const propio = await crearImpuesto(a.cuenta.id, 'IVA propio José');
  const ajeno = await crearImpuesto(b.cuenta.id, 'IVA ajeno sintético');
  const ids = [];
  let cursor = '';
  do {
    const respuesta = await get(
      `impuestos?limit=2${cursor ? `&cursor=${cursor}` : ''}`,
      a.tokens.access_token,
      { 'X-Empresa': b.cuenta.id },
    );
    assert.equal(respuesta.status, 200);
    const pagina = impuestosListaRespuestaSchema.parse(await respuesta.json());
    assert.ok(pagina.datos.every((f) => f.empresa_id === null || f.empresa_id === a.cuenta.id));
    ids.push(...pagina.datos.map((f) => f.id));
    cursor = pagina.siguiente_cursor ?? '';
    assert.ok(ids.length <= 5);
  } while (cursor);
  assert.equal(ids.length, 5);
  assert.equal(new Set(ids).size, 5);
  assert.ok(ids.includes(propio));
  assert.ok(!ids.includes(ajeno));
  const respuestas = await Promise.all([
    get('impuestos', a.tokens.access_token),
    get('impuestos', b.tokens.access_token),
  ]);
  const listas = await Promise.all(respuestas.map((r) => r.json()));
  assert.ok(!impuestosListaRespuestaSchema.parse(listas[0]).datos.some((f) => f.id === ajeno));
  assert.ok(!impuestosListaRespuestaSchema.parse(listas[1]).datos.some((f) => f.id === propio));
});

test('la búsqueda encuentra nombres sin acentos, claves SAT y errores pequeños de escritura', async () => {
  const { tokens, cuenta } = await iniciar();
  const impuesto = await crearImpuesto(cuenta.id, 'IVA de José');
  const jose = await get('impuestos?q=jose', tokens.access_token);
  assert.equal(jose.status, 200);
  assert.deepEqual(
    impuestosListaRespuestaSchema.parse(await jose.json()).datos.map((f) => f.id),
    [impuesto],
  );
  for (const q of ['kilógramo', 'kilgramo', 'KGM']) {
    const respuesta = await get(`unidades?q=${encodeURIComponent(q)}`, tokens.access_token);
    assert.equal(respuesta.status, 200);
    const datos = unidadesListaRespuestaSchema.parse(await respuesta.json()).datos;
    assert.ok(datos.some((f) => f.clave_sat === 'KGM'));
  }
});

test('la búsqueda trata comodines y fragmentos SQL como texto sin ampliar el resultado', async () => {
  const { tokens } = await iniciar();
  for (const q of ['%', '_', "' OR 1=1 --"]) {
    for (const ruta of ['unidades', 'impuestos']) {
      const respuesta = await get(`${ruta}?q=${encodeURIComponent(q)}`, tokens.access_token);
      assert.equal(respuesta.status, 200);
      const datos = (await respuesta.json()).datos;
      if (ruta === 'impuestos' && ['%', '_'].includes(q)) {
        // Ambos signos aparecen literalmente en los tres IVA; exento no los contiene.
        const impuestos = impuestosListaRespuestaSchema.parse({ datos, siguiente_cursor: null });
        assert.deepEqual(impuestos.datos.map((f) => f.clave).sort(), ['iva_0', 'iva_16', 'iva_8']);
      } else assert.deepEqual(datos, []);
    }
  }
});

test('las consultas rechazan empresa, cursores inválidos y páginas fuera del límite', async () => {
  const { tokens, cuenta } = await iniciar();
  for (const consulta of [
    'limit=0',
    'limit=51',
    'limit=1.5',
    'cursor=ajeno',
    `empresa_id=${cuenta.id}`,
    'limit=2&limit=3',
  ]) {
    const respuesta = await get(`unidades?${consulta}`, tokens.access_token);
    assert.equal(respuesta.status, 400);
    assert.equal((await respuesta.json()).code, 'VALIDACION');
  }
});

test('se requiere JWT vigente y el cierre de sesión retira acceso a ambos catálogos', async () => {
  const { tokens } = await iniciar();
  for (const ruta of ['unidades', 'impuestos']) assert.equal((await get(ruta)).status, 401);
  assert.equal(
    (await post('logout', { refresh_token: tokens.refresh_token }, { 'X-Client': 'native' }))
      .status,
    200,
  );
  for (const ruta of ['unidades', 'impuestos'])
    assert.equal((await get(ruta, tokens.access_token)).status, 401);
});

test('un rol privado sin permiso no accede al catálogo aunque tenga sesión y plan', async () => {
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
  for (const ruta of ['unidades', 'impuestos']) {
    const respuesta = await get(ruta, tokens.access_token);
    assert.equal(respuesta.status, 403);
    assert.equal((await respuesta.json()).code, 'SIN_PERMISO');
  }
  // Restablecer el rol permite que el fixture cierre todas las relaciones de esta prueba.
  await enEmpresa(cuenta.id, async () => {
    await cliente.query(
      `UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave='dueno')
      WHERE id=$1`,
      [cuenta.membresia_id],
    );
    await cliente.query('DELETE FROM rol WHERE empresa_id=$1', [cuenta.id]);
  });
});

test('sin módulos activos no se consulta catálogo y el ajuste se aplica sin renovar JWT', async () => {
  const { tokens, cuenta } = await iniciar();
  await enEmpresa(cuenta.id, async () => {
    await cliente.query(
      `INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor)
      SELECT empresa_id,id,'capacidad','crm',0 FROM suscripcion WHERE empresa_id=$1`,
      [cuenta.id],
    );
  });
  for (const ruta of ['unidades', 'impuestos']) {
    const respuesta = await get(ruta, tokens.access_token);
    assert.equal(respuesta.status, 403);
    assert.equal((await respuesta.json()).code, 'CAPACIDAD_NO_DISPONIBLE');
  }
});

test('suscripción vencida conserva lectura y cancelada la impide', async () => {
  const { tokens, cuenta } = await iniciar();
  for (const estado of ['vencida', 'cancelada']) {
    await enEmpresa(cuenta.id, () =>
      cliente
        .query('UPDATE suscripcion SET estado=$2 WHERE empresa_id=$1', [cuenta.id, estado])
        .then(() => {}),
    );
    for (const ruta of ['unidades', 'impuestos']) {
      const respuesta = await get(ruta, tokens.access_token);
      assert.equal(respuesta.status, estado === 'vencida' ? 200 : 403);
    }
  }
});

test('el catálogo global de unidades no expone escrituras', async () => {
  const { tokens } = await iniciar();
  const lista = unidadesListaRespuestaSchema.parse(
    await (await get('unidades', tokens.access_token)).json(),
  );
  for (const metodo of ['POST', 'PATCH', 'DELETE']) {
    const ruta = metodo === 'POST' ? 'unidades' : `unidades/${lista.datos[0]?.id}`;
    const respuesta = await fetch(`${origen.replace(/\/auth$/, '')}/${ruta}`, {
      method: metodo,
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    assert.equal(respuesta.status, 404);
  }
});

test('OpenAPI distingue ambos contratos, sus campos y las consultas autenticadas', () => {
  /** @type {ReturnType<typeof SwaggerModule.createDocument>} */
  const documento = cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build()),
  );
  const nombres = [];
  for (const [ruta, campo] of [
    ['unidades', 'clave_sat'],
    ['impuestos', 'tasa'],
  ]) {
    assert.ok(ruta && campo);
    const operacion = documento.paths[`/api/v1/${ruta}`]?.get;
    assert.ok(operacion);
    assert.ok(operacion?.security?.some((s) => Object.hasOwn(s, 'bearer')));
    for (const nombre of ['limit', 'cursor', 'q'])
      assert.ok(operacion.parameters?.some((p) => 'name' in p && p.name === nombre));
    const respuesta = operacion.responses?.['200'];
    assert.ok(respuesta && 'content' in respuesta);
    const referencia = respuesta.content?.['application/json']?.schema;
    assert.ok(referencia && '$ref' in referencia);
    const nombre = referencia.$ref.split('/').at(-1);
    assert.ok(nombre);
    nombres.push(nombre);
    const esquema = documento.components?.schemas?.[nombre];
    assert.ok(esquema && 'properties' in esquema);
    const datos = esquema.properties?.['datos'];
    assert.ok(datos && 'items' in datos && datos.items && 'properties' in datos.items);
    assert.ok(datos.items.properties?.[campo]);
  }
  assert.notEqual(nombres[0], nombres[1]);
});
