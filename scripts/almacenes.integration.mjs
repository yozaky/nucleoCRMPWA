import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { app, cliente, cuentaVerificada, empresaDelCorreo, origen, post } from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import {
  almacenSchema,
  almacenesListaRespuestaSchema,
  authAccesoRespuestaSchema,
  crearId,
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

/** @template T @param {string} empresa @param {()=>Promise<T>} accion */
async function enEmpresa(empresa, accion) {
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
      'UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave=$2) WHERE id=$1',
      [cuenta.membresia_id, rol],
    );
  });
  const acceso = await post(
    'login',
    { correo: datos.correo, password: datos.password },
    { 'X-Client': 'native' },
  );
  assert.equal(acceso.status, 200);
  return { cuenta, tokens: authAccesoRespuestaSchema.parse(await acceso.json()) };
}
/** @param {'GET'|'POST'|'PATCH'|'DELETE'} metodo @param {string} ruta @param {string} token @param {unknown} datos @param {Record<string,string>} cabeceras */
function peticion(metodo, ruta = 'almacenes', token = '', datos = undefined, cabeceras = {}) {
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
/** @param {Response} respuesta @param {number} estado @param {string} code */
async function error(respuesta, estado, code) {
  assert.equal(respuesta.status, estado);
  assert.equal((await respuesta.json()).code, code);
}
/** @param {string} token @param {Record<string,unknown>} datos */
async function crear(token, datos = { nombre: 'Bodega sintética' }) {
  const r = await peticion('POST', 'almacenes', token, datos);
  assert.equal(r.status, 201);
  return almacenSchema.parse(await r.json());
}
/** @param {string} token @param {string} consulta */
async function listar(token, consulta = '') {
  const r = await peticion('GET', `almacenes${consulta}`, token);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  return almacenesListaRespuestaSchema.parse(await r.json());
}
/** @param {string} token @param {string} id */
async function detalle(token, id) {
  const r = await peticion('GET', `almacenes/${id}`, token);
  assert.equal(r.status, 200);
  return almacenSchema.parse(await r.json());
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
/** @param {Awaited<ReturnType<typeof iniciar>>} usuario */
async function producto(usuario) {
  const tenant = app.get(TenantContext);
  return tenant.ejecutar(identidad(usuario), async () => {
    const unidad = await tenant.db.unidadMedida.findFirstOrThrow();
    const impuesto = await tenant.db.impuesto.findFirstOrThrow({
      where: { empresa_id: null, clave: 'iva_16' },
    });
    const fila = await tenant.db.producto.create({
      data: {
        empresa_id: usuario.cuenta.id,
        nombre: 'Producto sintético',
        tipo: 'producto',
        unidad_id: unidad.id,
        impuesto_id: impuesto.id,
        precio_venta: '10',
        precio_incluye_iva: false,
        controla_inventario: true,
      },
    });
    return fila.id;
  });
}
/** @param {Awaited<ReturnType<typeof iniciar>>} usuario @param {string} almacen_id @param {string} producto_id @param {string} cantidad @param {string|null} revierte_a */
function mover(usuario, almacen_id, producto_id, cantidad = '1', revierte_a = null) {
  return app.get(TenantContext).ejecutar(identidad(usuario), () =>
    app.get(InventarioService).registrarMovimiento({
      almacen_id,
      producto_id,
      cantidad,
      tipo: 'ajuste',
      revierte_a,
      clave_idempotencia: `almacen:${crearId()}`,
      ocurrio_en: '2026-10-18T12:00:00Z',
    }),
  );
}

test('CRUD conserva el almacén del registro y devuelve autoría, versiones y retirada lógica', async () => {
  const { tokens, cuenta } = await iniciar();
  const inicial = await listar(tokens.access_token);
  assert.equal(inicial.datos.length, 1);
  assert.equal(inicial.datos[0]?.es_principal, true);
  const almacen = await crear(tokens.access_token, { nombre: '  Bodega José  ' });
  assert.equal(almacen.nombre, 'Bodega José');
  assert.equal(almacen.creado_por, cuenta.membresia_id);
  assert.equal(almacen.es_principal, false);
  assert.equal(almacen.activo, true);
  const cambio = await peticion('PATCH', `almacenes/${almacen.id}`, tokens.access_token, {
    version: 1,
    nombre: 'Bodega editada',
  });
  assert.equal(cambio.status, 200);
  const editada = almacenSchema.parse(await cambio.json());
  assert.equal(editada.version, 2);
  const baja = await peticion('DELETE', `almacenes/${almacen.id}`, tokens.access_token, {
    version: 2,
  });
  assert.equal(baja.status, 200);
  const retirada = almacenSchema.parse(await baja.json());
  assert.equal(retirada.version, 3);
  assert.equal(retirada.activo, false);
  assert.ok(retirada.eliminado_en);
  for (const metodo of /** @type {const} */ (['GET', 'PATCH', 'DELETE']))
    await error(
      await peticion(
        metodo,
        `almacenes/${almacen.id}`,
        tokens.access_token,
        metodo === 'GET'
          ? undefined
          : { version: 3, ...(metodo === 'PATCH' ? { nombre: 'Retirada' } : {}) },
      ),
      404,
      'NO_ENCONTRADO',
    );
  assert.equal((await listar(tokens.access_token)).datos.length, 1);
});

for (const rol of /** @type {const} */ (['dueno', 'vendedor', 'caja_almacen', 'contador']))
  test(`el rol ${rol} consulta almacenes y solo guarda con inventario.mover`, async () => {
    const { tokens, cuenta } = await iniciar(rol);
    const principal = (await listar(tokens.access_token)).datos[0];
    assert.ok(principal);
    assert.equal((await detalle(tokens.access_token, principal.id)).id, principal.id);
    const autorizada = rol === 'dueno' || rol === 'caja_almacen';
    const alta = await peticion('POST', 'almacenes', tokens.access_token, {
      nombre: 'Bodega por rol',
    });
    if (autorizada) {
      assert.equal(alta.status, 201);
      const fila = almacenSchema.parse(await alta.json());
      assert.equal(
        (
          await peticion('PATCH', `almacenes/${fila.id}`, tokens.access_token, {
            version: 1,
            nombre: 'Cambio por rol',
          })
        ).status,
        200,
      );
      assert.equal(
        (await peticion('DELETE', `almacenes/${fila.id}`, tokens.access_token, { version: 2 }))
          .status,
        200,
      );
    } else {
      await error(alta, 403, 'SIN_PERMISO');
      for (const metodo of /** @type {const} */ (['PATCH', 'DELETE']))
        await error(
          await peticion(metodo, `almacenes/${principal.id}`, tokens.access_token, {
            version: 1,
            ...(metodo === 'PATCH' ? { nombre: 'Sin permiso' } : {}),
          }),
          403,
          'SIN_PERMISO',
        );
    }
    assert.ok(cuenta.id);
  });

test('promover otro principal actualiza ambas versiones y protege al principal activo', async () => {
  const { tokens } = await iniciar();
  const anterior = (await listar(tokens.access_token)).datos[0];
  assert.ok(anterior);
  for (const datos of [
    { version: 1, activo: false },
    { version: 1, es_principal: false },
  ])
    await error(
      await peticion('PATCH', `almacenes/${anterior.id}`, tokens.access_token, datos),
      409,
      'ESTADO_INVALIDO',
    );
  await error(
    await peticion('DELETE', `almacenes/${anterior.id}`, tokens.access_token, { version: 1 }),
    409,
    'ESTADO_INVALIDO',
  );
  const nueva = await crear(tokens.access_token, { nombre: 'Nueva principal', es_principal: true });
  assert.equal(nueva.es_principal, true);
  const desplazada = await detalle(tokens.access_token, anterior.id);
  assert.equal(desplazada.es_principal, false);
  assert.equal(desplazada.version, anterior.version + 1);
  await error(
    await peticion('PATCH', `almacenes/${anterior.id}`, tokens.access_token, {
      version: anterior.version,
      nombre: 'Obsoleto',
    }),
    409,
    'VERSION_CONFLICT',
  );
  assert.equal(
    (
      await peticion('PATCH', `almacenes/${anterior.id}`, tokens.access_token, {
        version: desplazada.version,
        es_principal: true,
      })
    ).status,
    200,
  );
  const lista = (await listar(tokens.access_token)).datos;
  assert.equal(lista.filter((f) => f.es_principal).length, 1);
  assert.ok(lista.find((f) => f.es_principal)?.activo);
});

test('promociones simultáneas de dos almacenes conservan un solo principal activo', async () => {
  const { tokens } = await iniciar();
  const a = await crear(tokens.access_token, { nombre: 'Bodega A' });
  const b = await crear(tokens.access_token, { nombre: 'Bodega B' });
  const respuestas = await Promise.all(
    [a, b].map((f) =>
      peticion('PATCH', `almacenes/${f.id}`, tokens.access_token, {
        version: 1,
        es_principal: true,
      }),
    ),
  );
  assert.ok(respuestas.every((r) => r.status === 200));
  const lista = (await listar(tokens.access_token)).datos;
  assert.equal(lista.filter((f) => f.es_principal && f.activo).length, 1);
});

test('ediciones simultáneas de una versión no sobrescriben la propuesta confirmada', async () => {
  const { tokens } = await iniciar();
  const fila = await crear(tokens.access_token);
  const respuestas = await Promise.all(
    ['Primera', 'Segunda'].map((nombre) =>
      peticion('PATCH', `almacenes/${fila.id}`, tokens.access_token, { version: 1, nombre }),
    ),
  );
  assert.deepEqual(respuestas.map((r) => r.status).sort(), [200, 409]);
  const rechazada = respuestas.find((r) => r.status === 409);
  assert.ok(rechazada);
  await error(rechazada, 409, 'VERSION_CONFLICT');
  assert.equal((await detalle(tokens.access_token, fila.id)).version, 2);
});

test('cada empresa aísla lista, detalle, edición y retirada aunque se falsifiquen cabeceras', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const ajena = await crear(b.tokens.access_token);
  const lista = await peticion('GET', 'almacenes', a.tokens.access_token, undefined, {
    'X-Empresa': b.cuenta.id,
  });
  assert.equal(lista.status, 200);
  assert.ok(
    almacenesListaRespuestaSchema
      .parse(await lista.json())
      .datos.every((f) => f.empresa_id === a.cuenta.id),
  );
  for (const metodo of /** @type {const} */ (['GET', 'PATCH', 'DELETE']))
    await error(
      await peticion(
        metodo,
        `almacenes/${ajena.id}`,
        a.tokens.access_token,
        metodo === 'GET'
          ? undefined
          : { version: 1, ...(metodo === 'PATCH' ? { nombre: 'Ajena' } : {}) },
      ),
      404,
      'NO_ENCONTRADO',
    );
  await error(
    await peticion('POST', 'almacenes', a.tokens.access_token, {
      nombre: 'Empresa falsa',
      empresa_id: b.cuenta.id,
    }),
    400,
    'VALIDACION',
  );
});

test('búsqueda y cursor recorren almacenes vigentes sin repetir ni interpretar comodines', async () => {
  const { tokens } = await iniciar();
  const jose = await crear(tokens.access_token, { nombre: 'José' });
  await crear(tokens.access_token, { nombre: 'Bodega' });
  assert.deepEqual(
    (await listar(tokens.access_token, '?q=jose')).datos.map((f) => f.id),
    [jose.id],
  );
  for (const q of ['%', '_', "' OR 1=1 --"])
    assert.deepEqual((await listar(tokens.access_token, `?q=${encodeURIComponent(q)}`)).datos, []);
  let cursor = '';
  const ids = [];
  do {
    const pagina = await listar(
      tokens.access_token,
      `?limit=1${cursor ? `&cursor=${cursor}` : ''}`,
    );
    ids.push(...pagina.datos.map((f) => f.id));
    cursor = pagina.siguiente_cursor ?? '';
    assert.ok(ids.length <= 3);
  } while (cursor);
  assert.equal(new Set(ids).size, 3);
});

test('cuerpos, identificadores y versiones inválidos no modifican almacenes', async () => {
  const { tokens } = await iniciar();
  const fila = await crear(tokens.access_token);
  for (const datos of [
    { version: 1 },
    { nombre: 'Sin versión' },
    { version: '1', nombre: 'Texto' },
    { version: 1, activo: 'false' },
    { version: 1, nombre: 'Falso', actualizado_por: fila.id },
  ])
    await error(
      await peticion('PATCH', `almacenes/${fila.id}`, tokens.access_token, datos),
      400,
      'VALIDACION',
    );
  for (const datos of [undefined, {}, { version: 0 }, { version: '1' }])
    await error(
      await peticion('DELETE', `almacenes/${fila.id}`, tokens.access_token, datos),
      400,
      'VALIDACION',
    );
  await error(
    await peticion('POST', 'almacenes', tokens.access_token, {
      nombre: 'Incompatible',
      es_principal: true,
      activo: false,
    }),
    400,
    'VALIDACION',
  );
  for (const metodo of /** @type {const} */ (['GET', 'PATCH', 'DELETE']))
    await error(
      await peticion(
        metodo,
        'almacenes/incorrecto',
        tokens.access_token,
        metodo === 'GET'
          ? undefined
          : { version: 1, ...(metodo === 'PATCH' ? { nombre: 'Cambio' } : {}) },
      ),
      400,
      'VALIDACION',
    );
  await error(await peticion('GET', 'almacenes?limit=51', tokens.access_token), 400, 'VALIDACION');
});

test('stock positivo o negativo impide desactivar o retirar y cero conserva el libro histórico', async () => {
  const usuario = await iniciar();
  const fila = await crear(usuario.tokens.access_token);
  const producto_id = await producto(usuario);
  await mover(usuario, fila.id, producto_id, '1.125');
  for (const metodo of /** @type {const} */ (['PATCH', 'DELETE']))
    await error(
      await peticion(metodo, `almacenes/${fila.id}`, usuario.tokens.access_token, {
        version: 1,
        ...(metodo === 'PATCH' ? { activo: false } : {}),
      }),
      409,
      'ESTADO_INVALIDO',
    );
  await mover(usuario, fila.id, producto_id, '-2');
  await error(
    await peticion('DELETE', `almacenes/${fila.id}`, usuario.tokens.access_token, { version: 1 }),
    409,
    'ESTADO_INVALIDO',
  );
  await mover(usuario, fila.id, producto_id, '0.875');
  assert.equal(
    (await peticion('DELETE', `almacenes/${fila.id}`, usuario.tokens.access_token, { version: 1 }))
      .status,
    200,
  );
  const historico = await enEmpresa(usuario.cuenta.id, () =>
    cliente.query(
      'SELECT cantidad::text FROM movimiento_inventario WHERE almacen_id=$1 ORDER BY id',
      [fila.id],
    ),
  );
  assert.equal(historico.rowCount, 3);
});

test('una reversa concurrente se coordina con la retirada y nunca deja saldo al retirarlo', async () => {
  const usuario = await iniciar();
  const producto_id = await producto(usuario);
  for (let intento = 0; intento < 3; intento++) {
    const fila = await crear(usuario.tokens.access_token, { nombre: `Bodega carrera ${intento}` });
    const original = await mover(usuario, fila.id, producto_id, '1');
    const [baja] = await Promise.all([
      peticion('DELETE', `almacenes/${fila.id}`, usuario.tokens.access_token, { version: 1 }),
      mover(usuario, fila.id, producto_id, '-1', original.id),
    ]);
    assert.ok([200, 409].includes(baja.status));
    if (baja.status === 409) {
      await error(baja, 409, 'ESTADO_INVALIDO');
      assert.equal(
        (
          await peticion('DELETE', `almacenes/${fila.id}`, usuario.tokens.access_token, {
            version: 1,
          })
        ).status,
        200,
      );
    }
    const stock = await enEmpresa(usuario.cuenta.id, () =>
      cliente.query('SELECT cantidad::text FROM existencia WHERE almacen_id=$1', [fila.id]),
    );
    assert.equal(stock.rows[0]?.cantidad, '0.000');
  }
});

test('suscripción, capacidad y sesión vigente protegen cada operación de almacenes', async () => {
  const { tokens, cuenta } = await iniciar();
  const fila = await crear(tokens.access_token);
  await enEmpresa(cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [cuenta.id]),
  );
  assert.equal((await detalle(tokens.access_token, fila.id)).id, fila.id);
  for (const metodo of /** @type {const} */ (['POST', 'PATCH', 'DELETE']))
    await error(
      await peticion(
        metodo,
        metodo === 'POST' ? 'almacenes' : `almacenes/${fila.id}`,
        tokens.access_token,
        metodo === 'POST'
          ? { nombre: 'Nueva' }
          : { version: 1, ...(metodo === 'PATCH' ? { nombre: 'Cambio' } : {}) },
      ),
      403,
      'SIN_PERMISO',
    );
  await enEmpresa(cuenta.id, async () => {
    await cliente.query("UPDATE suscripcion SET estado='activa' WHERE empresa_id=$1", [cuenta.id]);
    await cliente.query(
      `INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor) SELECT empresa_id,id,'capacidad','crm',0 FROM suscripcion WHERE empresa_id=$1`,
      [cuenta.id],
    );
  });
  for (const metodo of /** @type {const} */ (['GET', 'POST', 'PATCH', 'DELETE']))
    await error(
      await peticion(
        metodo,
        metodo === 'POST' ? 'almacenes' : `almacenes/${fila.id}`,
        tokens.access_token,
        metodo === 'GET'
          ? undefined
          : metodo === 'POST'
            ? { nombre: 'Nueva' }
            : { version: 1, ...(metodo === 'PATCH' ? { nombre: 'Cambio' } : {}) },
      ),
      403,
      'CAPACIDAD_NO_DISPONIBLE',
    );
  assert.equal(
    (await post('logout', { refresh_token: tokens.refresh_token }, { 'X-Client': 'native' }))
      .status,
    200,
  );
  assert.equal((await peticion('GET', 'almacenes', tokens.access_token)).status, 401);
});

test('el fallo de auditoría revierte una promoción con la creación y conserva un principal', async () => {
  const { tokens, cuenta } = await iniciar();
  const antes = (await listar(tokens.access_token)).datos;
  const bitacora = app.get(BitacoraService);
  const registrar = bitacora.registrar;
  bitacora.registrar = () => {
    throw new Error('Falla sintética de auditoría.');
  };
  try {
    assert.equal(
      (
        await peticion('POST', 'almacenes', tokens.access_token, {
          nombre: 'Alta no confirmada',
          es_principal: true,
        })
      ).status,
      500,
    );
  } finally {
    bitacora.registrar = registrar;
  }
  assert.deepEqual((await listar(tokens.access_token)).datos, antes);
  const nueva = await crear(tokens.access_token, {
    nombre: 'Promoción confirmada',
    es_principal: true,
  });
  const eventos = await enEmpresa(cuenta.id, () =>
    cliente.query(
      `SELECT accion,entidad_id,cambios FROM bitacora_auditoria WHERE empresa_id=$1 AND entidad_tipo='almacen' ORDER BY id`,
      [cuenta.id],
    ),
  );
  assert.deepEqual(
    eventos.rows.map((f) => ({ accion: f.accion, entidad_id: f.entidad_id })),
    [
      { accion: 'actualizar', entidad_id: antes[0]?.id },
      { accion: 'crear', entidad_id: nueva.id },
    ],
  );
  assert.ok(eventos.rows.every((f) => f.cambios === null));
});

test('OpenAPI documenta todos los endpoints autenticados y versiones de escritura', () => {
  /** @type {ReturnType<typeof SwaggerModule.createDocument>} */
  const doc = cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build()),
  );
  for (const [ruta, metodo, estado] of /** @type {const} */ ([
    ['/api/v1/almacenes', 'get', '200'],
    ['/api/v1/almacenes', 'post', '201'],
    ['/api/v1/almacenes/{id}', 'get', '200'],
    ['/api/v1/almacenes/{id}', 'patch', '200'],
    ['/api/v1/almacenes/{id}', 'delete', '200'],
  ])) {
    const op = doc.paths[ruta]?.[metodo];
    assert.ok(op);
    assert.ok(op.security?.some((s) => Object.hasOwn(s, 'bearer')));
    assert.ok(op.responses?.[estado]);
  }
});
