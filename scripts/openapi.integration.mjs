import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { app } from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';

const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/node_modules/@nestjs/swagger/dist/index.js')} */
const { SwaggerModule, DocumentBuilder } = requireApi('@nestjs/swagger');
const { cleanupOpenApiDoc } = requireApi('nestjs-zod');

test('OpenAPI documenta plantillas CSV autenticadas con los dos tipos permitidos', () => {
  /** @type {ReturnType<typeof SwaggerModule.createDocument>} */
  const documento = cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build()),
  );
  const operacion = documento.paths['/api/v1/importaciones/plantillas/{tipo}']?.get;
  assert.ok(operacion);
  assert.ok(operacion.security?.some((s) => Object.hasOwn(s, 'bearer')));
  const parametro = operacion.parameters?.find((p) => 'name' in p && p.name === 'tipo');
  assert.ok(parametro && 'schema' in parametro && parametro.schema && 'enum' in parametro.schema);
  assert.deepEqual(parametro.schema.enum, ['clientes', 'productos']);
  const respuesta = operacion.responses['200'];
  assert.ok(respuesta && 'content' in respuesta);
  assert.deepEqual(respuesta.content?.['text/csv']?.schema, { type: 'string', format: 'binary' });
});

test('OpenAPI documenta aplicación autenticada con versión y sin identidad en el cuerpo', () => {
  /** @type {ReturnType<typeof SwaggerModule.createDocument>} */
  const documento = cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build()),
  );
  const aplicar = documento.paths['/api/v1/importaciones/{id}/aplicar']?.post;
  assert.ok(aplicar);
  assert.ok(aplicar.security?.some((s) => Object.hasOwn(s, 'bearer')));
  const cuerpo = aplicar.requestBody;
  assert.ok(cuerpo && 'content' in cuerpo);
  const referencia = cuerpo.content['application/json']?.schema;
  assert.ok(referencia && '$ref' in referencia);
  const nombre = referencia.$ref.split('/').at(-1);
  assert.ok(nombre);
  const entrada = documento.components?.schemas?.[nombre];
  assert.ok(entrada && 'properties' in entrada);
  assert.deepEqual(entrada.required, ['version']);
  assert.equal(entrada.additionalProperties, false);
  assert.equal(entrada.properties?.['empresa_id'], undefined);
  assert.ok(aplicar.responses['200']);
});

test('OpenAPI documenta reporte paginado y muestra de importaciones con permisos de sesión', () => {
  /** @type {ReturnType<typeof SwaggerModule.createDocument>} */
  const documento = cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build()),
  );
  for (const ruta of ['reporte', 'vista-previa']) {
    const operacion = documento.paths[`/api/v1/importaciones/{id}/${ruta}`]?.get;
    assert.ok(operacion);
    assert.ok(operacion.security?.some((s) => Object.hasOwn(s, 'bearer')));
    const respuesta = operacion.responses['200'];
    assert.ok(respuesta && 'content' in respuesta);
    const referencia = respuesta.content?.['application/json']?.schema;
    assert.ok(referencia && '$ref' in referencia);
    const nombre = referencia.$ref.split('/').at(-1);
    assert.ok(nombre);
    const salida = documento.components?.schemas?.[nombre];
    assert.ok(salida && 'properties' in salida);
    assert.ok(salida.properties?.[ruta === 'reporte' ? 'errores' : 'muestra']);
    assert.equal(salida.properties?.['ruta_storage'], undefined);
  }
});

test('OpenAPI documenta carga multipart y consulta de importaciones sin referencias privadas', () => {
  /** @type {ReturnType<typeof SwaggerModule.createDocument>} */
  const documento = cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build()),
  );
  const carga = documento.paths['/api/v1/importaciones']?.post;
  const consulta = documento.paths['/api/v1/importaciones/{id}']?.get;
  assert.ok(carga && consulta);
  for (const operacion of [carga, consulta])
    assert.ok(operacion.security?.some((fila) => Object.hasOwn(fila, 'bearer')));
  const entrada = carga.requestBody;
  assert.ok(entrada && 'content' in entrada);
  const esquema = entrada.content['multipart/form-data']?.schema;
  assert.ok(esquema && 'properties' in esquema);
  assert.equal(esquema.additionalProperties, false);
  assert.deepEqual(esquema.required?.slice().sort(), ['archivo', 'mapeo_columnas', 'tipo']);
  const archivo = esquema.properties?.['archivo'];
  assert.ok(archivo && 'format' in archivo);
  assert.equal(archivo.format, 'binary');
  assert.equal(esquema.properties?.['empresa_id'], undefined);
  for (const [operacion, estado] of /** @type {const} */ ([
    [carga, '201'],
    [consulta, '200'],
  ])) {
    const respuesta = operacion?.responses?.[String(estado)];
    assert.ok(respuesta && 'content' in respuesta);
    const referencia = respuesta.content?.['application/json']?.schema;
    assert.ok(referencia && '$ref' in referencia);
    const nombre = referencia.$ref.split('/').at(-1);
    assert.ok(nombre);
    const salida = documento.components?.schemas?.[nombre];
    assert.ok(salida && 'properties' in salida);
    assert.ok(salida.properties?.['archivo_id']);
    assert.ok(salida.properties?.['estado']);
    assert.equal(salida.properties?.['ruta_storage'], undefined);
    assert.equal(salida.properties?.['archivo'], undefined);
  }
});

test('el documento OpenAPI completo separa listas de usuarios y auditoría con sus contratos públicos', () => {
  /** @type {ReturnType<typeof SwaggerModule.createDocument>} */
  const documento = cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build()),
  );
  /** @param {string} ruta */
  function lista(ruta) {
    const respuesta = documento.paths[ruta]?.get?.responses?.['200'];
    assert.ok(respuesta && 'content' in respuesta);
    const referencia = respuesta.content?.['application/json']?.schema;
    assert.ok(referencia && '$ref' in referencia);
    const nombre = referencia.$ref.split('/').at(-1);
    assert.ok(nombre);
    const esquema = documento.components?.schemas?.[nombre];
    assert.ok(esquema && 'properties' in esquema);
    const datos = esquema.properties?.['datos'];
    assert.ok(datos && 'items' in datos && datos.items && 'properties' in datos.items);
    return { nombre, campos: datos.items.properties };
  }
  const usuarios = lista('/api/v1/usuarios');
  const bitacora = lista('/api/v1/bitacora');
  assert.notEqual(usuarios.nombre, bitacora.nombre);
  assert.ok(usuarios.campos?.['usuario']);
  assert.ok(usuarios.campos?.['rol']);
  assert.equal(usuarios.campos?.['cambios'], undefined);
  assert.ok(bitacora.campos?.['accion']);
  assert.ok(bitacora.campos?.['cambios']);
  assert.ok(bitacora.campos?.['ip_truncada']);
  assert.equal(bitacora.campos?.['usuario'], undefined);
});

test('OpenAPI expone push autenticado con entrada estricta y resultados por operación', () => {
  /** @type {ReturnType<typeof SwaggerModule.createDocument>} */
  const documento = cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build()),
  );
  const push = documento.paths['/api/v1/sync/push']?.post;
  assert.ok(push);
  assert.ok(push?.security?.some((fila) => Object.hasOwn(fila, 'bearer')));
  assert.ok(push.parameters?.some((fila) => 'name' in fila && fila.name === 'X-App-Version'));
  const respuesta = push.responses?.['200'];
  assert.ok(respuesta && 'content' in respuesta);
  assert.ok(respuesta.content?.['application/json']?.schema);
  const entrada = push.requestBody;
  assert.ok(entrada && 'content' in entrada);
  const referencia = entrada.content['application/json']?.schema;
  assert.ok(referencia && '$ref' in referencia);
  const nombre = referencia.$ref.split('/').at(-1);
  assert.ok(nombre);
  const esquema = documento.components?.schemas?.[nombre];
  assert.ok(esquema && 'properties' in esquema);
  assert.equal(esquema.additionalProperties, false);
  assert.ok(esquema.properties?.['operaciones']);
  assert.equal(esquema.properties?.['empresa_id'], undefined);
});

test('OpenAPI expone bootstrap y pull autenticados con paginación y checkpoint final', () => {
  /** @type {ReturnType<typeof SwaggerModule.createDocument>} */
  const documento = cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build()),
  );
  for (const ruta of ['bootstrap', 'pull']) {
    const operacion = documento.paths[`/api/v1/sync/${ruta}`]?.get;
    assert.ok(operacion);
    assert.ok(operacion.security?.some((fila) => Object.hasOwn(fila, 'bearer')));
    const parametros = operacion.parameters
      ?.filter((fila) => 'name' in fila)
      .map((fila) => fila.name);
    assert.deepEqual(parametros?.sort(), ['X-App-Version', 'cursor', 'limit']);
    const respuesta = operacion.responses['200'];
    assert.ok(respuesta && 'content' in respuesta);
    const referencia = respuesta.content?.['application/json']?.schema;
    assert.ok(referencia && '$ref' in referencia);
    const nombre = referencia.$ref.split('/').at(-1);
    assert.ok(nombre);
    const esquema = documento.components?.schemas?.[nombre];
    assert.ok(esquema && 'properties' in esquema);
    assert.ok(esquema.properties?.['cambios']);
    assert.ok(esquema.properties?.['cursor']);
    assert.ok(esquema.properties?.['siguiente_cursor']);
    assert.equal(Boolean(esquema.properties?.['suscripcion']), ruta === 'bootstrap');
    assert.equal(Boolean(esquema.properties?.['entidades']), ruta === 'bootstrap');
  }
});
