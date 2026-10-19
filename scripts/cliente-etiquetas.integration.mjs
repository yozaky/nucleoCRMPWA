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
  crearCliente,
} from './etiquetas-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import {
  clienteEtiquetaSchema,
  clienteEtiquetasListaRespuestaSchema,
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
/** @param {string} padre @param {string} id */
function ruta(padre, id = '') {
  return `clientes/${padre}/etiquetas${id ? `/${id}` : ''}`;
}
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {string} padre @param {string} etiqueta_id @param {number|null} version */
async function asignar(p, padre, etiqueta_id, version = null) {
  const r = await pedir('POST', ruta(padre), p.token, { etiqueta_id, version });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  return clienteEtiquetaSchema.parse(await r.json());
}
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {string} padre @param {string} id @param {number} version */
async function retirar(p, padre, id, version) {
  const r = await pedir('DELETE', ruta(padre, id), p.token, { version });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  return clienteEtiquetaSchema.parse(await r.json());
}
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {string} padre @param {string} consulta */
async function listar(p, padre, consulta = '') {
  const r = await pedir('GET', `${ruta(padre)}${consulta}`, p.token);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  return clienteEtiquetasListaRespuestaSchema.parse(await r.json());
}
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {string} padre @param {string} id */
async function detalle(p, padre, id) {
  const r = await pedir('GET', ruta(padre, id), p.token);
  assert.equal(r.status, 200);
  return clienteEtiquetaSchema.parse(await r.json());
}
/** @param {Awaited<ReturnType<typeof iniciar>>} p */
async function preparar(p) {
  const padre = await crearCliente(p);
  const etiqueta = await enEmpresa(p.cuenta.id, async () => {
    const r = await cliente.query(
      "INSERT INTO etiqueta(empresa_id,nombre) VALUES($1,'Etiqueta sintética') RETURNING id::text",
      [p.cuenta.id],
    );
    return /** @type {string} */ (r.rows[0].id);
  });
  const id = await enEmpresa(p.cuenta.id, async () => {
    const r = await cliente.query(
      'INSERT INTO cliente_etiqueta(empresa_id,cliente_id,etiqueta_id) VALUES($1,$2,$3) RETURNING id::text',
      [p.cuenta.id, padre, etiqueta],
    );
    return /** @type {string} */ (r.rows[0].id);
  });
  return { padre, etiqueta, id };
}
/** @param {string} padre @param {string} id @param {string} etiqueta_id */
function operaciones(padre, id, etiqueta_id) {
  return /** @type {const} */ ([
    ['GET', ruta(padre), undefined],
    ['GET', ruta(padre, id), undefined],
    ['POST', ruta(padre), { etiqueta_id, version: null }],
    ['DELETE', ruta(padre, id), { version: 1 }],
  ]);
}

test('asigna, retira y reactiva conservando identidad, fecha y autoría con auditoría transaccional', async () => {
  const p = await iniciar();
  const padre = await crearCliente(p);
  const etiqueta = await crearEtiqueta(p);
  const primera = await asignar(p, padre, etiqueta.id);
  assert.equal(primera.version, 1);
  assert.equal(primera.creado_por, p.cuenta.membresia_id);
  assert.equal(primera.cliente_id, padre);
  assert.equal(primera.etiqueta_id, etiqueta.id);
  const retirada = await retirar(p, padre, primera.id, 1);
  assert.equal(retirada.version, 2);
  assert.ok(retirada.eliminado_en);
  assert.equal((await listar(p, padre)).datos.length, 0);
  assert.deepEqual((await listar(p, padre, '?estado=retirada')).datos, [retirada]);
  assert.deepEqual(await detalle(p, padre, primera.id), retirada);
  const activa = await asignar(p, padre, etiqueta.id, retirada.version);
  assert.equal(activa.id, primera.id);
  assert.equal(activa.version, 3);
  assert.equal(activa.creado_en, primera.creado_en);
  assert.equal(activa.creado_por, primera.creado_por);
  assert.equal(activa.eliminado_en, null);
  assert.equal(activa.actualizado_por, p.cuenta.membresia_id);
  await enEmpresa(p.cuenta.id, async () => {
    const eventos = await cliente.query(
      "SELECT accion,cambios FROM bitacora_auditoria WHERE entidad_tipo='cliente_etiqueta' AND entidad_id=$1 ORDER BY id",
      [primera.id],
    );
    assert.deepEqual(
      eventos.rows.map((f) => f.accion),
      ['crear', 'eliminar', 'actualizar'],
    );
    assert.ok(eventos.rows.every((f) => f.cambios === null));
    assert.equal(
      (
        await cliente.query('SELECT count(*)::int n FROM cliente_etiqueta WHERE cliente_id=$1', [
          padre,
        ])
      ).rows[0].n,
      1,
    );
  });
});

test('un alta repetida no crea filas, versiones ni auditorías adicionales', async () => {
  const p = await iniciar();
  const padre = await crearCliente(p);
  const etiqueta = await crearEtiqueta(p);
  const fila = await asignar(p, padre, etiqueta.id);
  assert.deepEqual(await asignar(p, padre, etiqueta.id), fila);
  assert.deepEqual(await asignar(p, padre, etiqueta.id, 1), fila);
  await enEmpresa(p.cuenta.id, async () =>
    assert.equal(
      (
        await cliente.query(
          "SELECT count(*)::int n FROM bitacora_auditoria WHERE entidad_tipo='cliente_etiqueta'",
          [],
        )
      ).rows[0].n,
      1,
    ),
  );
});

test('dos altas simultáneas devuelven la misma asociación con versión uno', async () => {
  const p = await iniciar();
  const padre = await crearCliente(p);
  const etiqueta = await crearEtiqueta(p);
  const [a, b] = await Promise.all([
    asignar(p, padre, etiqueta.id),
    asignar(p, padre, etiqueta.id),
  ]);
  assert.deepEqual(a, b);
  assert.equal(a?.version, 1);
  assert.equal((await listar(p, padre)).datos.length, 1);
});

test('solo una reactivación concurrente con la misma versión se confirma', async () => {
  const p = await iniciar();
  const padre = await crearCliente(p);
  const etiqueta = await crearEtiqueta(p);
  const fila = await asignar(p, padre, etiqueta.id);
  await retirar(p, padre, fila.id, 1);
  const respuestas = await Promise.all(
    [1, 2].map(() => pedir('POST', ruta(padre), p.token, { etiqueta_id: etiqueta.id, version: 2 })),
  );
  assert.deepEqual(respuestas.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await detalle(p, padre, fila.id)).version, 3);
});

test('retirar en paralelo con un reenvío del alta nunca resucita el vínculo', async () => {
  const p = await iniciar();
  const padre = await crearCliente(p);
  const etiqueta = await crearEtiqueta(p);
  const fila = await asignar(p, padre, etiqueta.id);
  const respuestas = await Promise.all([
    pedir('POST', ruta(padre), p.token, { etiqueta_id: etiqueta.id, version: null }),
    pedir('DELETE', ruta(padre, fila.id), p.token, { version: 1 }),
  ]);
  assert.ok([200, 409].includes(respuestas[0]?.status ?? 0));
  assert.equal(respuestas[1]?.status, 200);
  const final = await detalle(p, padre, fila.id);
  assert.equal(final.version, 2);
  assert.ok(final.eliminado_en);
});

test('lista hasta cincuenta por cursor y busca sin acentos sobre el nombre de etiqueta', async () => {
  const p = await iniciar();
  const padre = await crearCliente(p);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "WITH nuevas AS (INSERT INTO etiqueta(empresa_id,nombre) SELECT $1,'Etiqueta '||n FROM generate_series(1,52)n RETURNING id) INSERT INTO cliente_etiqueta(empresa_id,cliente_id,etiqueta_id) SELECT $1,$2,id FROM nuevas",
      [p.cuenta.id, padre],
    ),
  );
  const primera = await listar(p, padre);
  assert.equal(primera.datos.length, 50);
  assert.ok(primera.siguiente_cursor);
  const ultima = await listar(p, padre, `?cursor=${primera.siguiente_cursor}`);
  assert.equal(ultima.datos.length, 2);
  assert.equal(ultima.siguiente_cursor, null);
  assert.equal(new Set([...primera.datos, ...ultima.datos].map((f) => f.id)).size, 52);
  const etiqueta = await crearEtiqueta(p, { nombre: 'José sintético' });
  const jose = await asignar(p, padre, etiqueta.id);
  assert.deepEqual(
    (await listar(p, padre, '?q=jose')).datos.map((f) => f.id),
    [jose.id],
  );
  for (const q of ['%', '_', "' OR 1=1 --"])
    assert.equal((await listar(p, padre, `?q=${encodeURIComponent(q)}`)).datos.length, 0);
  await retirar(p, padre, jose.id, 1);
  assert.equal((await listar(p, padre, '?q=jose')).datos.length, 0);
  assert.deepEqual(
    (await listar(p, padre, '?estado=retirada&q=jose')).datos.map((f) => f.id),
    [jose.id],
  );
});

test('RLS y el padre aíslan todas las rutas y las referencias a etiquetas entre empresas', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const pa = await crearCliente(a);
  const pb = await crearCliente(b);
  const ea = await crearEtiqueta(a);
  const eb = await crearEtiqueta(b);
  const propia = await asignar(a, pa, ea.id);
  const ajena = await asignar(b, pb, eb.id);
  for (const [metodo, direccion, cuerpo] of operaciones(pb, ajena.id, eb.id))
    await error(await pedir(metodo, direccion, a.token, cuerpo), 404, 'NO_ENCONTRADO');
  await error(
    await pedir('POST', ruta(pa), a.token, { etiqueta_id: eb.id, version: null }),
    404,
    'NO_ENCONTRADO',
  );
  const otro = await crearCliente(a);
  for (const id of [propia.id, ajena.id])
    for (const metodo of /** @type {const} */ (['GET', 'DELETE']))
      await error(
        await pedir(
          metodo,
          ruta(otro, id),
          a.token,
          metodo === 'DELETE' ? { version: 1 } : undefined,
        ),
        404,
        'NO_ENCONTRADO',
      );
  assert.equal((await detalle(b, pb, ajena.id)).version, 1);
});

test('vendedor propio asigna y retira en su cliente sin administrar catálogo ni ampliar alcance', async () => {
  const p = await iniciar('vendedor');
  const datos = await preparar(p);
  const ajeno = await crearCliente(p, false);
  for (const [metodo, direccion, cuerpo] of operaciones(ajeno, datos.id, datos.etiqueta))
    await error(await pedir(metodo, direccion, p.token, cuerpo), 404, 'NO_ENCONTRADO');
  await retirar(p, datos.padre, datos.id, 1);
  const reactivada = await asignar(p, datos.padre, datos.etiqueta, 2);
  assert.equal(reactivada.creado_por, null);
  assert.equal(reactivada.actualizado_por, p.cuenta.membresia_id);
  await error(
    await pedir('POST', 'etiquetas', p.token, { nombre: 'No guardar' }),
    403,
    'SIN_PERMISO',
  );
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE membresia SET alcance_datos='todos' WHERE id=$1", [
      p.cuenta.membresia_id,
    ]),
  );
  await asignar(p, ajeno, datos.etiqueta);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE membresia SET alcance_datos='propios' WHERE id=$1", [
      p.cuenta.membresia_id,
    ]),
  );
  await error(await pedir('GET', ruta(ajeno), p.token), 404, 'NO_ENCONTRADO');
});

for (const rol of /** @type {const} */ (['contador', 'caja_almacen']))
  test(`${rol} conserva solo los accesos autorizados a etiquetas del cliente`, async () => {
    const p = await iniciar(rol);
    const d = await preparar(p);
    for (const [metodo, direccion, cuerpo] of operaciones(d.padre, d.id, d.etiqueta)) {
      if (metodo === 'GET' && rol === 'contador')
        assert.equal((await pedir(metodo, direccion, p.token)).status, 200);
      else await error(await pedir(metodo, direccion, p.token, cuerpo), 403, 'SIN_PERMISO');
    }
  });

for (const campo of ['eliminado_en', 'bloqueado_en', 'anonimizado_en'])
  test(`el padre con ${campo} oculta todas las asociaciones y conserva historia`, async () => {
    const p = await iniciar();
    const d = await preparar(p);
    await enEmpresa(p.cuenta.id, () =>
      cliente.query(`UPDATE cliente SET ${campo}=now() WHERE id=$1`, [d.padre]),
    );
    for (const [metodo, direccion, cuerpo] of operaciones(d.padre, d.id, d.etiqueta))
      await error(await pedir(metodo, direccion, p.token, cuerpo), 404, 'NO_ENCONTRADO');
    await error(
      await pedir('GET', `${ruta(d.padre)}?estado=retirada`, p.token),
      404,
      'NO_ENCONTRADO',
    );
    await enEmpresa(p.cuenta.id, async () =>
      assert.equal(
        (await cliente.query('SELECT version FROM cliente_etiqueta WHERE id=$1', [d.id])).rows[0]
          .version,
        1,
      ),
    );
  });

test('una etiqueta retirada se omite y no se asigna, pero su vínculo conocido puede retirarse', async () => {
  const p = await iniciar();
  const padre = await crearCliente(p);
  const etiqueta = await crearEtiqueta(p);
  const fila = await asignar(p, padre, etiqueta.id);
  assert.equal(
    (await pedir('DELETE', `etiquetas/${etiqueta.id}`, p.token, { version: 1 })).status,
    200,
  );
  assert.equal((await listar(p, padre)).datos.length, 0);
  await error(await pedir('GET', ruta(padre, fila.id), p.token), 404, 'NO_ENCONTRADO');
  await error(
    await pedir('POST', ruta(padre), p.token, { etiqueta_id: etiqueta.id, version: 1 }),
    404,
    'NO_ENCONTRADO',
  );
  assert.equal((await retirar(p, padre, fila.id, 1)).version, 2);
  assert.equal((await listar(p, padre, '?estado=retirada')).datos.length, 0);
});

test('valida identificadores, versiones y filtros sin admitir padres ni campos del servidor en el cuerpo', async () => {
  const p = await iniciar();
  const d = await preparar(p);
  for (const cuerpo of [
    { etiqueta_id: d.etiqueta },
    { etiqueta_id: 'otro', version: null },
    { etiqueta_id: d.etiqueta, version: 0 },
    { etiqueta_id: d.etiqueta, version: '1' },
    { etiqueta_id: d.etiqueta, version: null, cliente_id: d.padre },
    { etiqueta_id: d.etiqueta, version: null, empresa_id: p.cuenta.id },
    { etiqueta_id: d.etiqueta, version: null, id: d.id },
  ])
    await error(await pedir('POST', ruta(d.padre), p.token, cuerpo), 400, 'VALIDACION');
  for (const q of [
    'limit=51',
    'cursor=otro',
    'estado=otra',
    'estado=activa&estado=retirada',
    `cliente_id=${d.padre}`,
  ])
    await error(await pedir('GET', `${ruta(d.padre)}?${q}`, p.token), 400, 'VALIDACION');
  await error(await pedir('DELETE', ruta(d.padre, d.id), p.token, {}), 400, 'VALIDACION');
  await error(await pedir('GET', ruta('otro'), p.token), 400, 'VALIDACION');
  assert.equal((await detalle(p, d.padre, d.id)).version, 1);
});

test('una versión antigua o un alta repetida después de una baja no cambia el vínculo', async () => {
  const p = await iniciar();
  const padre = await crearCliente(p);
  const etiqueta = await crearEtiqueta(p);
  await error(
    await pedir('POST', ruta(padre), p.token, { etiqueta_id: etiqueta.id, version: 1 }),
    409,
    'VERSION_CONFLICT',
  );
  const fila = await asignar(p, padre, etiqueta.id);
  await error(
    await pedir('DELETE', ruta(padre, fila.id), p.token, { version: 2 }),
    409,
    'VERSION_CONFLICT',
  );
  await retirar(p, padre, fila.id, 1);
  for (const version of [null, 1])
    await error(
      await pedir('POST', ruta(padre), p.token, { etiqueta_id: etiqueta.id, version }),
      409,
      'VERSION_CONFLICT',
    );
  assert.ok((await detalle(p, padre, fila.id)).eliminado_en);
  await asignar(p, padre, etiqueta.id, 2);
  await error(
    await pedir('POST', ruta(padre), p.token, { etiqueta_id: etiqueta.id, version: 2 }),
    409,
    'VERSION_CONFLICT',
  );
});

test('la suscripción vencida conserva consulta y la cancelada no permite consultar asociaciones', async () => {
  const p = await iniciar();
  const d = await preparar(p);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  assert.equal((await listar(p, d.padre)).datos.length, 1);
  for (const [metodo, direccion, cuerpo] of operaciones(d.padre, d.id, d.etiqueta).filter(
    (o) => o[0] !== 'GET',
  ))
    await error(await pedir(metodo, direccion, p.token, cuerpo), 403, 'SIN_PERMISO');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='cancelada' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  await error(await pedir('GET', ruta(d.padre), p.token), 403, 'SIN_PERMISO');
});

test('sin CRM las cuatro rutas rechazan el acceso', async () => {
  const p = await iniciar();
  const d = await preparar(p);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor) SELECT empresa_id,id,'capacidad','crm',0 FROM suscripcion WHERE empresa_id=$1",
      [p.cuenta.id],
    ),
  );
  for (const [metodo, direccion, cuerpo] of operaciones(d.padre, d.id, d.etiqueta))
    await error(await pedir(metodo, direccion, p.token, cuerpo), 403, 'CAPACIDAD_NO_DISPONIBLE');
});

test('un fallo de auditoría revierte alta, baja y reactivación y no afecta reenvíos sin cambios', async () => {
  const p = await iniciar();
  const padre = await crearCliente(p);
  const a = await crearEtiqueta(p, { nombre: 'Activa' });
  const b = await crearEtiqueta(p, { nombre: 'Retirada' });
  const c = await crearEtiqueta(p, { nombre: 'Nueva' });
  const activa = await asignar(p, padre, a.id);
  const retirada = await asignar(p, padre, b.id);
  const baja = await retirar(p, padre, retirada.id, 1);
  const bitacora = app.get(BitacoraService);
  const original = bitacora.registrar;
  bitacora.registrar = () => {
    throw new Error('Fallo sintético.');
  };
  try {
    assert.equal(
      (await pedir('POST', ruta(padre), p.token, { etiqueta_id: c.id, version: null })).status,
      500,
    );
    assert.equal(
      (await pedir('POST', ruta(padre), p.token, { etiqueta_id: b.id, version: 2 })).status,
      500,
    );
    assert.equal(
      (await pedir('DELETE', ruta(padre, activa.id), p.token, { version: 1 })).status,
      500,
    );
    assert.deepEqual(await asignar(p, padre, a.id), activa);
  } finally {
    bitacora.registrar = original;
  }
  assert.deepEqual(await detalle(p, padre, activa.id), activa);
  assert.deepEqual(await detalle(p, padre, retirada.id), baja);
  assert.equal((await listar(p, padre)).datos.length, 1);
  assert.equal((await listar(p, padre, '?estado=retirada')).datos.length, 1);
});

for (const cambio of ['responsable', 'etiqueta', 'suspension'])
  test(`la asignación revalida ${cambio} después de esperar el bloqueo`, async () => {
    const p = await iniciar('vendedor');
    const d = await preparar(p);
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
    const solicitud = pedir('POST', ruta(d.padre), p.token, {
      etiqueta_id: d.etiqueta,
      version: null,
    });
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
      if (cambio === 'responsable')
        await cliente.query('UPDATE cliente SET responsable_id=NULL WHERE id=$1', [d.padre]);
      else if (cambio === 'etiqueta')
        await cliente.query('UPDATE etiqueta SET eliminado_en=now() WHERE id=$1', [d.etiqueta]);
      else
        await cliente.query("UPDATE membresia SET estado='suspendida' WHERE id=$1", [
          p.cuenta.membresia_id,
        ]);
      await cliente.query('COMMIT');
      abierta = false;
      await error(
        await solicitud,
        cambio === 'suspension' ? 401 : 404,
        cambio === 'suspension' ? 'NO_AUTENTICADO' : 'NO_ENCONTRADO',
      );
    } finally {
      clearTimeout(reloj);
      if (abierta) await cliente.query('ROLLBACK');
      limites.bloquearEmpresa = original;
      await solicitud;
    }
    await enEmpresa(p.cuenta.id, async () =>
      assert.equal(
        (await cliente.query('SELECT version FROM cliente_etiqueta WHERE id=$1', [d.id])).rows[0]
          .version,
        1,
      ),
    );
  });

test('las cuatro rutas exigen autenticación', async () => {
  for (const [metodo, direccion, cuerpo] of operaciones(crearId(), crearId(), crearId()))
    await error(await pedir(metodo, direccion, '', cuerpo), 401, 'NO_AUTENTICADO');
});
test('OpenAPI describe las cuatro operaciones autenticadas y una asignación que devuelve estado 200', () => {
  /** @type {ReturnType<typeof SwaggerModule.createDocument>} */
  const doc = cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build()),
  );
  for (const [direccion, metodos] of /** @type {const} */ ([
    ['/api/v1/clientes/{cliente_id}/etiquetas', ['get', 'post']],
    ['/api/v1/clientes/{cliente_id}/etiquetas/{id}', ['get', 'delete']],
  ]))
    for (const metodo of metodos) {
      const op = doc.paths[direccion]?.[metodo];
      assert.ok(op);
      assert.ok(op.security?.some((s) => Object.hasOwn(s, 'bearer')));
      assert.ok(op.responses?.['200']);
    }
  const parametros = doc.paths['/api/v1/clientes/{cliente_id}/etiquetas']?.get?.parameters;
  for (const nombre of ['cliente_id', 'limit', 'cursor', 'q', 'estado'])
    assert.ok(parametros?.some((p) => 'name' in p && p.name === nombre));
});
