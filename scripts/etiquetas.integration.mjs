import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import {
  app,
  cliente,
  iniciar,
  enEmpresa,
  pedir,
  error,
  crearEtiqueta,
} from './etiquetas-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import {
  etiquetaSchema,
  etiquetasListaRespuestaSchema,
  crearId,
} from '../packages/shared/dist/index.js';
const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
const { BitacoraService } = requireApi('./dist/common/bitacora.service.js');
/** @type {typeof import('../apps/api/src/planes/limites.service.js')} */
const { LimitesService } = requireApi('./dist/planes/limites.service.js');
/** @type {typeof import('../apps/api/node_modules/@nestjs/swagger/dist/index.js')} */
const { SwaggerModule, DocumentBuilder } = requireApi('@nestjs/swagger');
const { cleanupOpenApiDoc } = requireApi('nestjs-zod');
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {string} consulta */
async function listar(p, consulta = '') {
  const r = await pedir('GET', `etiquetas${consulta}`, p.token);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  return etiquetasListaRespuestaSchema.parse(await r.json());
}
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {string} id */
async function detalle(p, id) {
  const r = await pedir('GET', `etiquetas/${id}`, p.token);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  return etiquetaSchema.parse(await r.json());
}
/** @param {string} id */
function operaciones(id) {
  return /** @type {const} */ ([
    ['GET', 'etiquetas', undefined],
    ['GET', `etiquetas/${id}`, undefined],
    ['POST', 'etiquetas', { nombre: 'Otra sintética' }],
    ['PATCH', `etiquetas/${id}`, { version: 1, color: null }],
    ['DELETE', `etiquetas/${id}`, { version: 1 }],
  ]);
}

test('CRUD normaliza nombre, conserva autoría, limpia color y mantiene historia con auditoría sin cuerpo', async () => {
  const p = await iniciar();
  const fila = await crearEtiqueta(p, { nombre: ' Mayorista sintética ', color: '#1B4965' });
  assert.equal(fila.nombre, 'Mayorista sintética');
  assert.equal(fila.version, 1);
  assert.equal(fila.empresa_id, p.cuenta.id);
  assert.equal(fila.creado_por, p.cuenta.membresia_id);
  assert.deepEqual(await detalle(p, fila.id), fila);
  const cambio = await pedir('PATCH', `etiquetas/${fila.id}`, p.token, { version: 1, color: null });
  assert.equal(cambio.status, 200);
  assert.equal(etiquetaSchema.parse(await cambio.json()).version, 2);
  assert.equal((await detalle(p, fila.id)).color, null);
  const baja = await pedir('DELETE', `etiquetas/${fila.id}`, p.token, { version: 2 });
  assert.equal(baja.status, 200);
  const retirada = etiquetaSchema.parse(await baja.json());
  assert.equal(retirada.version, 3);
  assert.ok(retirada.eliminado_en);
  assert.equal((await listar(p)).datos.length, 0);
  for (const [metodo, ruta, cuerpo] of operaciones(fila.id).filter(
    (o) => o[1] === `etiquetas/${fila.id}`,
  ))
    await error(await pedir(metodo, ruta, p.token, cuerpo), 404, 'NO_ENCONTRADO');
  await enEmpresa(p.cuenta.id, async () => {
    const historial = await cliente.query(
      "SELECT accion,cambios FROM bitacora_auditoria WHERE entidad_tipo='etiqueta' AND entidad_id=$1 ORDER BY id",
      [fila.id],
    );
    assert.deepEqual(
      historial.rows.map((f) => f.accion),
      ['crear', 'actualizar', 'eliminar'],
    );
    assert.ok(historial.rows.every((f) => f.cambios === null));
    assert.equal(
      (await cliente.query('SELECT version FROM etiqueta WHERE id=$1', [fila.id])).rows[0].version,
      3,
    );
  });
});

test('página por cursor sin duplicados y búsqueda sin acentos con comodines literales', async () => {
  const p = await iniciar();
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO etiqueta(empresa_id,nombre) SELECT $1,'Etiqueta '||n FROM generate_series(1,52)n",
      [p.cuenta.id],
    ),
  );
  const primera = await listar(p);
  assert.equal(primera.datos.length, 50);
  assert.ok(primera.siguiente_cursor);
  const ultima = await listar(p, `?cursor=${primera.siguiente_cursor}`);
  assert.equal(ultima.datos.length, 2);
  assert.equal(ultima.siguiente_cursor, null);
  assert.equal(new Set([...primera.datos, ...ultima.datos].map((f) => f.id)).size, 52);
  const jose = await crearEtiqueta(p, { nombre: 'José sintético' });
  assert.deepEqual(
    (await listar(p, '?q=jose')).datos.map((f) => f.id),
    [jose.id],
  );
  for (const q of ['%', '_', "' OR 1=1 --"])
    assert.equal((await listar(p, `?q=${encodeURIComponent(q)}`)).datos.length, 0);
});

test('RLS aísla lista, detalle y mutaciones; un nombre de otra empresa no reserva el local', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const ajena = await crearEtiqueta(b);
  assert.equal((await listar(a)).datos.length, 0);
  for (const [metodo, ruta, cuerpo] of operaciones(ajena.id).filter(
    (o) => o[1] === `etiquetas/${ajena.id}`,
  ))
    await error(await pedir(metodo, ruta, a.token, cuerpo), 404, 'NO_ENCONTRADO');
  await crearEtiqueta(a);
  const falsa = await pedir('GET', 'etiquetas', a.token, undefined, {
    'X-Empresa-Id': b.cuenta.id,
  });
  assert.equal(falsa.status, 200);
  assert.ok(
    etiquetasListaRespuestaSchema
      .parse(await falsa.json())
      .datos.every((f) => f.empresa_id === a.cuenta.id),
  );
  assert.equal((await detalle(b, ajena.id)).version, 1);
});

for (const rol of /** @type {const} */ (['vendedor', 'contador', 'caja_almacen']))
  test(`${rol} recibe solo los accesos permitidos al catálogo compartido`, async () => {
    const p = await iniciar(rol);
    const id = await enEmpresa(
      p.cuenta.id,
      async () =>
        (
          await cliente.query(
            "INSERT INTO etiqueta(empresa_id,nombre) VALUES($1,'Sintética') RETURNING id::text",
            [p.cuenta.id],
          )
        ).rows[0].id,
    );
    for (const [metodo, ruta, cuerpo] of operaciones(id)) {
      if (metodo === 'GET' && rol !== 'caja_almacen')
        assert.equal((await pedir(metodo, ruta, p.token)).status, 200);
      else await error(await pedir(metodo, ruta, p.token, cuerpo), 403, 'SIN_PERMISO');
    }
  });

test('vendedor con todos administra etiquetas y cambiar a propios se aplica sin renovar token', async () => {
  const p = await iniciar('vendedor', 'todos');
  const fila = await crearEtiqueta(p);
  assert.equal(
    (await pedir('PATCH', `etiquetas/${fila.id}`, p.token, { version: 1, color: '#ABC123' }))
      .status,
    200,
  );
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE membresia SET alcance_datos='propios' WHERE id=$1", [
      p.cuenta.membresia_id,
    ]),
  );
  for (const [metodo, ruta, cuerpo] of operaciones(fila.id).filter((o) => o[0] !== 'GET'))
    await error(await pedir(metodo, ruta, p.token, cuerpo), 403, 'SIN_PERMISO');
});

test('el nombre exacto permanece reservado tras baja y una edición no invade otro nombre', async () => {
  const p = await iniciar();
  const primera = await crearEtiqueta(p, { nombre: 'Mayorista' });
  const otra = await crearEtiqueta(p, { nombre: 'Minorista' });
  await error(
    await pedir('PATCH', `etiquetas/${otra.id}`, p.token, { version: 1, nombre: ' Mayorista ' }),
    409,
    'ESTADO_INVALIDO',
  );
  assert.equal((await detalle(p, otra.id)).version, 1);
  assert.equal(
    (await pedir('DELETE', `etiquetas/${primera.id}`, p.token, { version: 1 })).status,
    200,
  );
  await error(
    await pedir('POST', 'etiquetas', p.token, { nombre: 'Mayorista' }),
    409,
    'ESTADO_INVALIDO',
  );
  await crearEtiqueta(p, { nombre: 'mayorista' });
});

test('dos altas concurrentes del mismo nombre solo confirman una', async () => {
  const p = await iniciar();
  const respuestas = await Promise.all(
    [1, 2].map(() => pedir('POST', 'etiquetas', p.token, { nombre: 'Nombre único sintético' })),
  );
  assert.deepEqual(respuestas.map((r) => r.status).sort(), [201, 409]);
  assert.equal((await listar(p)).datos.length, 1);
});

test('una sola edición concurrente se confirma y las versiones obsoletas no borran ni mezclan', async () => {
  const p = await iniciar();
  const fila = await crearEtiqueta(p);
  const respuestas = await Promise.all(
    ['Uno', 'Dos'].map((nombre) =>
      pedir('PATCH', `etiquetas/${fila.id}`, p.token, { version: 1, nombre }),
    ),
  );
  assert.deepEqual(respuestas.map((r) => r.status).sort(), [200, 409]);
  for (const metodo of /** @type {const} */ (['PATCH', 'DELETE']))
    await error(
      await pedir(metodo, `etiquetas/${fila.id}`, p.token, {
        version: 1,
        ...(metodo === 'PATCH' ? { color: '#111111' } : {}),
      }),
      409,
      'VERSION_CONFLICT',
    );
  assert.equal((await detalle(p, fila.id)).version, 2);
  assert.equal((await detalle(p, fila.id)).color, null);
});

test('la entrada es estricta en campos, color, páginas y versiones', async () => {
  const p = await iniciar();
  const fila = await crearEtiqueta(p);
  for (const campo of ['id', 'empresa_id', 'creado_por', 'versiones_campos', 'eliminado_en'])
    await error(
      await pedir('POST', 'etiquetas', p.token, { nombre: 'Otra', [campo]: null }),
      400,
      'VALIDACION',
    );
  for (const cuerpo of [
    { version: 1 },
    { nombre: 'Cambio' },
    { version: 0, color: null },
    { version: 1, color: '#fff' },
    { version: 1, nombre: ' ' },
  ])
    await error(await pedir('PATCH', `etiquetas/${fila.id}`, p.token, cuerpo), 400, 'VALIDACION');
  for (const q of ['limit=51', 'cursor=otro', 'q=uno&q=dos', `empresa_id=${p.cuenta.id}`])
    await error(await pedir('GET', `etiquetas?${q}`, p.token), 400, 'VALIDACION');
  await error(await pedir('DELETE', `etiquetas/${fila.id}`, p.token, {}), 400, 'VALIDACION');
  await error(await pedir('GET', 'etiquetas/otro', p.token), 400, 'VALIDACION');
  assert.equal((await detalle(p, fila.id)).version, 1);
});

test('la suscripción vencida conserva lectura y la cancelada rechaza el catálogo', async () => {
  const p = await iniciar();
  const fila = await crearEtiqueta(p);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  assert.equal((await listar(p)).datos.length, 1);
  for (const [metodo, ruta, cuerpo] of operaciones(fila.id).filter((o) => o[0] !== 'GET'))
    await error(await pedir(metodo, ruta, p.token, cuerpo), 403, 'SIN_PERMISO');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='cancelada' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  await error(await pedir('GET', 'etiquetas', p.token), 403, 'SIN_PERMISO');
});

test('sin CRM ninguna ruta permite consultar o cambiar etiquetas', async () => {
  const p = await iniciar();
  const fila = await crearEtiqueta(p);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor) SELECT empresa_id,id,'capacidad','crm',0 FROM suscripcion WHERE empresa_id=$1",
      [p.cuenta.id],
    ),
  );
  for (const [metodo, ruta, cuerpo] of operaciones(fila.id))
    await error(await pedir(metodo, ruta, p.token, cuerpo), 403, 'CAPACIDAD_NO_DISPONIBLE');
});

test('la auditoría revierte altas, ediciones y bajas si falla su registro', async () => {
  const p = await iniciar();
  const fila = await crearEtiqueta(p);
  const bitacora = app.get(BitacoraService);
  const original = bitacora.registrar;
  bitacora.registrar = () => {
    throw new Error('Fallo sintético.');
  };
  try {
    for (const [metodo, ruta, cuerpo] of operaciones(fila.id).filter((o) => o[0] !== 'GET'))
      assert.equal((await pedir(metodo, ruta, p.token, cuerpo)).status, 500);
  } finally {
    bitacora.registrar = original;
  }
  assert.deepEqual(await detalle(p, fila.id), fila);
  assert.equal((await listar(p)).datos.length, 1);
});

for (const cambio of ['alcance', 'suscripcion', 'suspension'])
  test(`revalida ${cambio} después de esperar el bloqueo empresarial`, async () => {
    const p = await iniciar('vendedor', 'todos');
    const limites = app.get(LimitesService);
    const original = limites.bloquearEmpresa;
    let avisar = () => {};
    const llegada = new Promise((resolver) => {
      avisar = () => resolver(true);
    });
    limites.bloquearEmpresa = () => {
      avisar();
      return original.call(limites);
    };
    let abierta = true;
    let reloj;
    await cliente.query('BEGIN');
    await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [p.cuenta.id]);
    await cliente.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text,0))', [
      `nucleo:cupos:${p.cuenta.id}`,
    ]);
    const solicitud = pedir('POST', 'etiquetas', p.token, { nombre: 'No guardar' });
    try {
      assert.equal(
        await Promise.race([
          llegada,
          new Promise((resolver) => {
            reloj = setTimeout(() => resolver(false), 5000);
          }),
        ]),
        true,
      );
      if (cambio === 'alcance')
        await cliente.query("UPDATE membresia SET alcance_datos='propios' WHERE id=$1", [
          p.cuenta.membresia_id,
        ]);
      else if (cambio === 'suspension')
        await cliente.query("UPDATE membresia SET estado='suspendida' WHERE id=$1", [
          p.cuenta.membresia_id,
        ]);
      else
        await cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [
          p.cuenta.id,
        ]);
      await cliente.query('COMMIT');
      abierta = false;
      await error(
        await solicitud,
        cambio === 'suspension' ? 401 : 403,
        cambio === 'suspension' ? 'NO_AUTENTICADO' : 'SIN_PERMISO',
      );
    } finally {
      clearTimeout(reloj);
      if (abierta) await cliente.query('ROLLBACK');
      limites.bloquearEmpresa = original;
      await solicitud;
    }
    await enEmpresa(p.cuenta.id, async () =>
      assert.equal(
        (
          await cliente.query('SELECT count(*)::int AS n FROM etiqueta WHERE empresa_id=$1', [
            p.cuenta.id,
          ])
        ).rows[0].n,
        0,
      ),
    );
  });

test('todas las rutas exigen autenticación', async () => {
  for (const [metodo, ruta, cuerpo] of operaciones(crearId()))
    await error(await pedir(metodo, ruta, '', cuerpo), 401, 'NO_AUTENTICADO');
});
test('OpenAPI describe CRUD autenticado con versión y filtros sin campos de empresa', () => {
  /** @type {ReturnType<typeof SwaggerModule.createDocument>} */
  const doc = cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build()),
  );
  for (const [ruta, metodos] of /** @type {const} */ ([
    ['/api/v1/etiquetas', ['get', 'post']],
    ['/api/v1/etiquetas/{id}', ['get', 'patch', 'delete']],
  ]))
    for (const metodo of metodos) {
      const op = doc.paths[ruta]?.[metodo];
      assert.ok(op);
      assert.ok(op.security?.some((s) => Object.hasOwn(s, 'bearer')));
      assert.ok(op.responses?.[metodo === 'post' ? '201' : '200']);
    }
});
