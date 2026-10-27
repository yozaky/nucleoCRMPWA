import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { avisosListaSchema, avisoBandejaSchema } from '../packages/shared/dist/index.js';
import { app, cliente } from './auth-fixture.mjs';
import { iniciar, pedir, enEmpresa, error } from './crm-fixture.mjs';
import { crearAviso } from './notificaciones-fixture.mjs';
test('OpenAPI conserva autenticación y una página completa ocupa menos de veinte kB', async () => {
  const p = await iniciar();
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO notificacion(empresa_id,usuario_id,tipo,titulo,cuerpo) SELECT $1,$2,'sistema','Aviso','Información privada sintética' FROM generate_series(1,50)",
      [p.cuenta.id, p.cuenta.usuario_id],
    ),
  );
  const r = await pedir('GET', 'notificaciones', p.token);
  assert.equal(r.status, 200);
  const texto = await r.text();
  assert.ok(Buffer.byteLength(texto) < 20000);
  assert.equal(avisosListaSchema.parse(JSON.parse(texto)).datos.length, 50);
  const req = createRequire(new URL('../apps/api/package.json', import.meta.url));
  /** @type {typeof import('../apps/api/node_modules/@nestjs/swagger/dist/index.js')} */ const {
    SwaggerModule,
    DocumentBuilder,
  } = req('@nestjs/swagger');
  const { cleanupOpenApiDoc } = req('nestjs-zod');
  /** @type {import('../apps/api/node_modules/@nestjs/swagger/dist/index.js').OpenAPIObject} */
  const documento = cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build()),
  );
  for (const [ruta, metodo] of /** @type {Array<[string,'get'|'post'|'patch'|'delete']>} */ ([
    ['/api/v1/notificaciones', 'get'],
    ['/api/v1/notificaciones/{id}/leer', 'patch'],
    ['/api/v1/dispositivos', 'post'],
    ['/api/v1/dispositivos/{id}/push', 'post'],
    ['/api/v1/dispositivos/{id}', 'delete'],
    ['/api/v1/push/configuracion', 'get'],
  ])) {
    const op = documento.paths[ruta]?.[metodo];
    assert.ok(op);
    assert.ok(op.security?.some((s) => Object.hasOwn(s, 'bearer')));
  }
});
test('bandeja privada pagina sin repetir, filtra no leídas y omite contenido de negocio', async () => {
  const p = await iniciar('caja_almacen', 'gratis');
  const ids = [];
  for (let i = 0; i < 3; i++) ids.push(await crearAviso(p, 'cobro'));
  const r = await pedir('GET', 'notificaciones?limit=2', p.token);
  assert.equal(r.status, 200, await r.clone().text());
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  const a = avisosListaSchema.parse(await r.json());
  assert.equal(a.datos.length, 2);
  assert.ok(a.siguiente_cursor);
  const texto = JSON.stringify(a);
  for (const privado of ['sintético', '123.45', 'usuario_id', 'ref_id', 'empresa_id'])
    assert.equal(texto.includes(privado), false);
  const b = avisosListaSchema.parse(
    await (
      await pedir('GET', 'notificaciones?limit=2&cursor=' + a.siguiente_cursor, p.token)
    ).json(),
  );
  assert.deepEqual(new Set([...a.datos, ...b.datos].map((x) => x.id)), new Set(ids));
  assert.equal(b.siguiente_cursor, null);
  const aviso = a.datos[0];
  assert.ok(aviso);
  const leido = await pedir('PATCH', `notificaciones/${aviso.id}/leer`, p.token, {
    version: aviso.version,
  });
  assert.equal(leido.status, 200, await leido.clone().text());
  const d = avisoBandejaSchema.parse(await leido.json());
  assert.ok(d.leida_en);
  assert.equal(d.version, aviso.version + 1);
  await error(
    await pedir('PATCH', `notificaciones/${aviso.id}/leer`, p.token, { version: aviso.version }),
    409,
    'VERSION_CONFLICT',
  );
  const no = avisosListaSchema.parse(
    await (await pedir('GET', 'notificaciones?estado=no_leidas', p.token)).json(),
  );
  assert.equal(no.datos.length, 2);
});
test('dos empresas y dos destinatarios del mismo negocio no comparten avisos ni lectura', async () => {
  const a = await iniciar(),
    b = await iniciar('vendedor'),
    id = await crearAviso(a);
  await enEmpresa(a.cuenta.id, () =>
    cliente.query(
      "INSERT INTO membresia(empresa_id,usuario_id,rol_id) VALUES($1,$2,(SELECT id FROM rol WHERE empresa_id IS NULL AND clave='vendedor'))",
      [a.cuenta.id, b.cuenta.usuario_id],
    ),
  );
  const ajeno = await crearAviso(a, 'tarea', b.cuenta.usuario_id);
  const propios = avisosListaSchema.parse(
    await (await pedir('GET', 'notificaciones', a.token)).json(),
  );
  assert.deepEqual(
    propios.datos.map((x) => x.id),
    [id],
  );
  assert.equal(
    avisosListaSchema.parse(await (await pedir('GET', 'notificaciones', b.token)).json()).datos
      .length,
    0,
  );
  for (const [token, aviso] of [
    [a.token, ajeno],
    [b.token, id],
  ])
    await error(
      await pedir('PATCH', `notificaciones/${aviso}/leer`, token, { version: 1 }),
      404,
      'NO_ENCONTRADO',
    );
  await error(
    await pedir('GET', 'notificaciones?usuario_id=' + b.cuenta.usuario_id, a.token),
    400,
    'VALIDACION',
  );
  await error(await pedir('GET', 'notificaciones'), 401, 'NO_AUTENTICADO');
});
test('lectura personal funciona en suscripción vencida y se retira en cancelada', async () => {
  const p = await iniciar('contador', 'negocio'),
    id = await crearAviso(p);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  assert.equal((await pedir('GET', 'notificaciones', p.token)).status, 200);
  assert.equal(
    (await pedir('PATCH', `notificaciones/${id}/leer`, p.token, { version: 1 })).status,
    200,
  );
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='cancelada' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  await error(await pedir('GET', 'notificaciones', p.token), 403, 'SIN_PERMISO');
});
