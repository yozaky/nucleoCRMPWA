import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  crearId,
  clienteSchema,
  impuestoSchema,
  impuestosListaRespuestaSchema,
  unidadMedidaSchema,
  almacenSchema,
  syncBootstrapRespuestaSchema,
  syncPullRespuestaSchema,
} from '../packages/shared/dist/index.js';
import {
  app,
  cliente,
  ConfigService,
  cuentaVerificada,
  empresaDelCorreo,
  origen,
  post,
} from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';

/** @type {typeof import('../apps/api/src/auth/seguridad.js')} */
const seguridad = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/auth/seguridad.js')).href
);

async function iniciar() {
  const datos = await cuentaVerificada();
  const respuesta = await post(
    'login',
    { correo: datos.correo, password: datos.password },
    { 'X-Client': 'native' },
  );
  assert.equal(respuesta.status, 200);
  const tokens = await respuesta.json();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  return { datos, tokens, cuenta };
}

/** @param {string} empresa @param {() => Promise<void>} trabajo */
async function enEmpresa(empresa, trabajo) {
  await cliente.query('BEGIN');
  try {
    await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [empresa]);
    await trabajo();
    await cliente.query('COMMIT');
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  }
}

/** @param {Awaited<ReturnType<typeof iniciar>>} dueno @param {number} cantidad @param {string|null} responsable */
async function sembrar(dueno, cantidad, responsable = dueno.cuenta.membresia_id) {
  /** @type {string[]} */
  let ids = [];
  await enEmpresa(dueno.cuenta.id, async () => {
    const filas = await cliente.query(
      `INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id,correo,limite_credito,saldo_cache)
      SELECT $1,'persona','Cliente sintético '||n,$3,'sintetico@example.test',1234.50,-0.01
      FROM generate_series(1,$2::integer) n RETURNING id`,
      [dueno.cuenta.id, cantidad, responsable],
    );
    ids = filas.rows.map((fila) => fila.id);
  });
  return ids.sort();
}

/** @param {string} token @param {'bootstrap'|'pull'} ruta @param {Record<string,string>} consulta @param {Record<string,string>} cabeceras */
function solicitar(token, ruta = 'bootstrap', consulta = {}, cabeceras = {}) {
  return fetch(`${origen.replace(/\/auth$/, '')}/sync/${ruta}?${new URLSearchParams(consulta)}`, {
    headers: { Authorization: `Bearer ${token}`, 'X-App-Version': '0.0.0', ...cabeceras },
  });
}

/** @param {string} token @param {'bootstrap'|'pull'} ruta @param {Record<string,string>} consulta */
async function pagina(token, ruta = 'bootstrap', consulta = {}) {
  const respuesta = await solicitar(token, ruta, consulta);
  assert.equal(respuesta.status, 200, `Descarga ${ruta}: ${respuesta.status}`);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  const cuerpo =
    ruta === 'bootstrap'
      ? syncBootstrapRespuestaSchema.parse(await respuesta.json())
      : syncPullRespuestaSchema.parse(await respuesta.json());
  const avance = respuesta.headers.get('x-sync-progreso');
  if (cuerpo.siguiente_cursor) assert.ok(Number(avance) > 0 && Number(avance) < 1);
  else assert.equal(avance, null);
  return cuerpo;
}

/** @param {string} token @param {'bootstrap'|'pull'} ruta @param {Record<string,string>} consulta */
async function descargar(token, ruta = 'bootstrap', consulta = {}) {
  /** @type {import('../packages/shared/dist/index.js').CambioSync[]} */
  const cambios = [];
  const cursores = new Set();
  let siguiente = consulta;
  for (let n = 0; n < 150; n++) {
    const respuesta = await pagina(token, ruta, siguiente);
    cambios.push(...respuesta.cambios);
    if (!respuesta.siguiente_cursor) {
      assert.ok(respuesta.cursor);
      return { cambios, cursor: respuesta.cursor };
    }
    assert.equal(respuesta.cursor, null);
    assert.equal(cursores.has(respuesta.siguiente_cursor), false);
    cursores.add(respuesta.siguiente_cursor);
    siguiente = { ...consulta, cursor: respuesta.siguiente_cursor };
  }
  throw new Error('La descarga no terminó en el máximo de páginas de la prueba.');
}

/** @param {string} empresa @param {number|null} maximo */
async function cupo(empresa, maximo) {
  await enEmpresa(empresa, async () => {
    await cliente.query(
      `INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor)
      SELECT empresa_id,id,'limite','clientes',$2 FROM suscripcion WHERE empresa_id=$1`,
      [empresa, maximo],
    );
  });
}

/** @param {Awaited<ReturnType<typeof iniciar>>} dueno @param {'vendedor'|'contador'|'caja_almacen'} rol */
async function miembro(dueno, rol = 'vendedor') {
  const otra = await iniciar();
  let membresia = '';
  let sesion = '';
  await enEmpresa(dueno.cuenta.id, async () => {
    const fila = await cliente.query(
      `INSERT INTO membresia(empresa_id,usuario_id,rol_id,alcance_datos)
      VALUES($1,$2,(SELECT id FROM rol WHERE empresa_id IS NULL AND clave=$3),$4) RETURNING id`,
      [dueno.cuenta.id, otra.cuenta.usuario_id, rol, rol === 'vendedor' ? 'propios' : 'todos'],
    );
    membresia = fila.rows[0].id;
    const nueva = await cliente.query(
      `INSERT INTO sesion(usuario_id,empresa_id,refresh_hash,familia_id,expira_en)
      VALUES($1,$2,$3,uuidv7(),clock_timestamp()+interval '30 days') RETURNING id`,
      [otra.cuenta.usuario_id, dueno.cuenta.id, seguridad.crearTokenOpaco().hash],
    );
    sesion = nueva.rows[0].id;
  });
  const token = await app.get(seguridad.AccessTokenService).crear(
    {
      empresa_id: dueno.cuenta.id,
      usuario_id: otra.cuenta.usuario_id,
      membresia_id: membresia,
      rol,
    },
    sesion,
  );
  return { token, membresia };
}

test('bootstrap pagina catálogos y más de 50 clientes con la misma fecha, sin duplicados ni datos internos', async () => {
  const dueno = await iniciar();
  await cupo(dueno.cuenta.id, 80);
  const ids = await sembrar(dueno, 63);
  const otra = await iniciar();
  const ajenos = await sembrar(otra, 2);
  const descarga = await descargar(dueno.tokens.access_token, 'bootstrap', { limit: '7' });
  const clientes = descarga.cambios.filter((fila) => fila.entidad === 'cliente');
  assert.deepEqual(
    clientes.map((fila) => fila.id),
    ids,
  );
  assert.equal(
    new Set(descarga.cambios.map((fila) => `${fila.entidad}:${fila.id}`)).size,
    descarga.cambios.length,
  );
  assert.equal(
    descarga.cambios.some((fila) => ajenos.includes(fila.id)),
    false,
  );
  for (const fila of descarga.cambios) {
    assert.equal(fila.accion, 'upsert');
    if (fila.entidad === 'cliente') {
      const datos = clienteSchema.parse(fila.datos);
      assert.equal(datos.empresa_id, dueno.cuenta.id);
      assert.equal(datos.limite_credito, '1234.50');
      assert.equal(datos.saldo_cache, '-0.01');
      assert.equal(Object.hasOwn(fila.datos ?? {}, 'versiones_campos'), false);
    } else if (fila.entidad === 'unidad_medida') unidadMedidaSchema.parse(fila.datos);
    else if (fila.entidad === 'impuesto') impuestoSchema.parse(fila.datos);
    else if (fila.entidad === 'almacen') almacenSchema.parse(fila.datos);
    else assert.fail('Se descargó un dominio que no fue sembrado en esta prueba.');
  }
});

test('los desempates conservan microsegundos, aunque las fechas caigan en el mismo milisegundo', async () => {
  const dueno = await iniciar();
  const ids = [crearId(), crearId(), crearId()];
  await enEmpresa(dueno.cuenta.id, async () => {
    for (const [n, id] of ids.entries())
      await cliente.query(
        `INSERT INTO cliente(id,empresa_id,tipo,nombre,actualizado_en)
      VALUES($1,$2,'persona','Sintético',$3::timestamptz)`,
        [id, dueno.cuenta.id, `2026-01-01T00:00:00.00000${3 - n}Z`],
      );
  });
  const descarga = await descargar(dueno.tokens.access_token, 'pull', { limit: '1' });
  assert.deepEqual(
    descarga.cambios.filter((c) => c.entidad === 'cliente').map((c) => c.id),
    [...ids].reverse(),
  );
});

test('la página predeterminada tiene 25 cambios y repetir su continuación conserva el intervalo', async () => {
  const dueno = await iniciar();
  await cupo(dueno.cuenta.id, 80);
  await sembrar(dueno, 65);
  const primera = await pagina(dueno.tokens.access_token);
  assert.equal(primera.cambios.length, 25);
  assert.ok(primera.siguiente_cursor);
  const consulta = { cursor: primera.siguiente_cursor, limit: '3' };
  const a = await pagina(dueno.tokens.access_token, 'bootstrap', consulta);
  const b = await pagina(dueno.tokens.access_token, 'bootstrap', consulta);
  assert.equal(a.cambios.length, 3);
  assert.deepEqual(a, b);
  const bootstrap = syncBootstrapRespuestaSchema.parse(a);
  assert.equal(bootstrap.suscripcion.limites.clientes.usado, '65');
  assert.deepEqual(bootstrap.entidades, [
    'unidad_medida',
    'impuesto',
    'cliente',
    'categoria_producto',
    'almacen',
    'producto',
    'contacto',
    'direccion',
    'etiqueta',
    'cliente_etiqueta',
    'nota',
    'actividad',
  ]);
});

test('los impuestos permiten el sistema y los propios, sin filtrar los de otra empresa', async () => {
  const dueno = await iniciar();
  const otra = await iniciar();
  const ids = [crearId(), crearId()];
  for (const [n, cuenta] of [dueno, otra].entries())
    await enEmpresa(cuenta.cuenta.id, async () => {
      await cliente.query(
        `INSERT INTO impuesto(id,empresa_id,clave,nombre,tipo,tasa)
        VALUES($1,$2,'iva_16','Impuesto sintético','IVA',0.16)`,
        [ids[n], cuenta.cuenta.id],
      );
    });
  for (const ruta of /** @type {const} */ (['bootstrap', 'pull'])) {
    const descarga = await descargar(dueno.tokens.access_token, ruta, { limit: '1' });
    const impuestos = descarga.cambios.filter((c) => c.entidad === 'impuesto');
    assert.equal(impuestos.length, 5);
    assert.ok(impuestos.some((c) => c.id === ids[0]));
    assert.equal(
      impuestos.some((c) => c.id === ids[1]),
      false,
    );
    for (const fila of impuestos) {
      const impuesto = impuestoSchema.parse(fila.datos);
      assert.ok(impuesto.empresa_id === null || impuesto.empresa_id === dueno.cuenta.id);
    }
  }
});

test('los impuestos descargan la versión real y su retirada sin ampliar los siete campos públicos', async () => {
  const dueno = await iniciar();
  const id = crearId();
  await enEmpresa(dueno.cuenta.id, async () => {
    await cliente.query(
      `INSERT INTO impuesto(id,empresa_id,clave,nombre,tipo,tasa)
      VALUES($1,$2,'iva_16','IVA propio sintético','IVA',0.16)`,
      [id, dueno.cuenta.id],
    );
  });
  const inicial = await descargar(dueno.tokens.access_token);
  assert.equal(inicial.cambios.find((c) => c.id === id)?.version, 1);
  await enEmpresa(dueno.cuenta.id, async () => {
    await cliente.query('UPDATE impuesto SET nombre=$2,version=999 WHERE id=$1', [
      id,
      'Nombre propio actualizado',
    ]);
  });
  const editada = await descargar(dueno.tokens.access_token, 'pull', { cursor: inicial.cursor });
  const cambio = editada.cambios.find((c) => c.id === id);
  assert.equal(cambio?.version, 2);
  assert.equal(cambio?.accion, 'upsert');
  assert.equal(impuestoSchema.parse(cambio?.datos).nombre, 'Nombre propio actualizado');
  assert.equal(Object.keys(cambio?.datos ?? {}).length, 7);
  await enEmpresa(dueno.cuenta.id, async () => {
    await cliente.query('UPDATE impuesto SET eliminado_en=clock_timestamp() WHERE id=$1', [id]);
  });
  const retirada = await descargar(dueno.tokens.access_token, 'pull', { cursor: editada.cursor });
  assert.deepEqual(
    retirada.cambios.find((c) => c.id === id),
    {
      entidad: 'impuesto',
      accion: 'delete',
      id,
      version: 3,
      datos: null,
    },
  );
  const bootstrap = await descargar(dueno.tokens.access_token);
  assert.equal(
    bootstrap.cambios.some((c) => c.id === id),
    false,
  );
  const lista = await fetch(`${origen.replace(/\/auth$/, '')}/impuestos`, {
    headers: { Authorization: `Bearer ${dueno.tokens.access_token}` },
  });
  assert.equal(lista.status, 200);
  assert.equal(
    impuestosListaRespuestaSchema.parse(await lista.json()).datos.some((fila) => fila.id === id),
    false,
  );
});

test('bootstrap respeta el cupo total entre páginas y pull conserva cambios aunque el plan haya bajado', async () => {
  const dueno = await iniciar();
  await sembrar(dueno, 40);
  const inicial = await descargar(dueno.tokens.access_token, 'bootstrap', { limit: '4' });
  assert.equal(inicial.cambios.filter((c) => c.entidad === 'cliente').length, 30);
  const pull = await descargar(dueno.tokens.access_token, 'pull');
  assert.equal(pull.cambios.filter((c) => c.entidad === 'cliente').length, 40);
  await cupo(dueno.cuenta.id, 0);
  const cero = await descargar(dueno.tokens.access_token);
  assert.equal(
    cero.cambios.some((c) => c.entidad === 'cliente'),
    false,
  );
  await cupo(dueno.cuenta.id, null);
  const sinLimite = await descargar(dueno.tokens.access_token);
  assert.equal(sinLimite.cambios.filter((c) => c.entidad === 'cliente').length, 40);
});

test('pull usa un traslape inclusivo de dos minutos desde el checkpoint del servidor', async () => {
  const dueno = await iniciar();
  const inicial = await descargar(dueno.tokens.access_token);
  const hasta = JSON.parse(
    Buffer.from(inicial.cursor.split('.')[0] ?? '', 'base64url').toString(),
  ).hasta;
  const ids = [crearId(), crearId(), crearId()];
  await enEmpresa(dueno.cuenta.id, async () => {
    for (const [n, id] of ids.entries())
      await cliente.query(
        `INSERT INTO cliente(id,empresa_id,tipo,nombre,actualizado_en)
      VALUES($1,$2,'persona','Sintético',$3::timestamptz - ($4::integer * interval '1 second'))`,
        [id, dueno.cuenta.id, hasta, 121 - n],
      );
  });
  const pull = await descargar(dueno.tokens.access_token, 'pull', {
    cursor: inicial.cursor,
    limit: '1',
  });
  assert.deepEqual(
    pull.cambios.filter((c) => c.entidad === 'cliente').map((c) => c.id),
    ids.slice(1),
  );
});

test('las ediciones durante una descarga quedan para el siguiente intervalo sin avanzar el checkpoint a mitad', async () => {
  const dueno = await iniciar();
  const ids = await sembrar(dueno, 3);
  const primera = await pagina(dueno.tokens.access_token, 'pull', { limit: '11' });
  assert.ok(primera.siguiente_cursor);
  assert.equal(primera.cursor, null);
  await enEmpresa(dueno.cuenta.id, async () => {
    await cliente.query('UPDATE cliente SET nombre=$2 WHERE id=$1', [
      ids[1],
      'Edición sintética posterior',
    ]);
  });
  const resto = await descargar(dueno.tokens.access_token, 'pull', {
    cursor: primera.siguiente_cursor,
    limit: '1',
  });
  assert.equal(
    resto.cambios.some((c) => c.id === ids[1]),
    false,
  );
  const siguiente = await descargar(dueno.tokens.access_token, 'pull', { cursor: resto.cursor });
  const editada = siguiente.cambios.find((c) => c.id === ids[1]);
  assert.ok(editada);
  assert.equal(clienteSchema.parse(editada.datos).nombre, 'Edición sintética posterior');
});

test('los borrados, bloqueados y anonimizados retiran datos locales sin devolver datos personales', async () => {
  const dueno = await iniciar();
  const ids = await sembrar(dueno, 4);
  await enEmpresa(dueno.cuenta.id, async () => {
    await cliente.query('UPDATE cliente SET eliminado_en=clock_timestamp() WHERE id=$1', [ids[0]]);
    await cliente.query('UPDATE cliente SET bloqueado_en=clock_timestamp() WHERE id=$1', [ids[1]]);
    await cliente.query('UPDATE cliente SET anonimizado_en=clock_timestamp() WHERE id=$1', [
      ids[2],
    ]);
  });
  const pull = await descargar(dueno.tokens.access_token, 'pull', { limit: '1' });
  for (const id of ids.slice(0, 3)) {
    const fila = pull.cambios.find((c) => c.id === id);
    assert.ok(fila);
    assert.equal(fila.accion, 'delete');
    assert.equal(fila.datos, null);
    assert.equal(fila.version, 2);
  }
  const bootstrap = await descargar(dueno.tokens.access_token);
  assert.equal(
    bootstrap.cambios.some((c) => c.id === ids[0]),
    false,
  );
});

test('vendedor descarga solo propios y una ampliación de alcance invalida el cursor anterior', async () => {
  const dueno = await iniciar();
  const vendedor = await miembro(dueno);
  const propios = await sembrar(dueno, 2, vendedor.membresia);
  const ajenos = await sembrar(dueno, 2);
  const inicial = await descargar(vendedor.token);
  assert.deepEqual(
    inicial.cambios.filter((c) => c.entidad === 'cliente').map((c) => c.id),
    propios,
  );
  await enEmpresa(dueno.cuenta.id, async () => {
    await cliente.query("UPDATE membresia SET alcance_datos='todos' WHERE id=$1", [
      vendedor.membresia,
    ]);
  });
  assert.equal((await solicitar(vendedor.token, 'pull', { cursor: inicial.cursor })).status, 409);
  const ampliada = await descargar(vendedor.token);
  assert.equal(
    ampliada.cambios.filter((c) => c.entidad === 'cliente').length,
    propios.length + ajenos.length,
  );
});

test('una reasignación obliga a rehacer la descarga y retira el cliente que dejó de ser propio', async () => {
  const dueno = await iniciar();
  const vendedor = await miembro(dueno);
  const ids = await sembrar(dueno, 1, vendedor.membresia);
  const inicial = await descargar(vendedor.token);
  await enEmpresa(dueno.cuenta.id, async () => {
    await cliente.query('UPDATE cliente SET responsable_id=$2 WHERE id=$1', [
      ids[0],
      dueno.cuenta.membresia_id,
    ]);
  });
  assert.equal((await solicitar(vendedor.token, 'pull', { cursor: inicial.cursor })).status, 409);
  const nueva = await descargar(vendedor.token);
  assert.equal(
    nueva.cambios.some((c) => c.id === ids[0]),
    false,
  );
});

test('caja recibe solo nombre, teléfono y saldo; contador recibe clientes sin poder escribirlos', async () => {
  const dueno = await iniciar();
  await sembrar(dueno, 1);
  const caja = await miembro(dueno, 'caja_almacen');
  const contador = await miembro(dueno, 'contador');
  const limitada = await descargar(caja.token);
  const fila = limitada.cambios.find((c) => c.entidad === 'cliente');
  assert.ok(fila?.datos);
  assert.deepEqual(Object.keys(fila.datos).sort(), ['id', 'nombre', 'saldo_cache', 'telefono']);
  const consulta = await descargar(contador.token);
  assert.ok(clienteSchema.parse(consulta.cambios.find((c) => c.entidad === 'cliente')?.datos));
});

test('los cursores rechazan alteraciones, otra empresa, otro usuario y otra ruta', async () => {
  const dueno = await iniciar();
  const otra = await iniciar();
  const vendedor = await miembro(dueno);
  const inicial = await pagina(dueno.tokens.access_token, 'bootstrap', { limit: '1' });
  assert.ok(inicial.siguiente_cursor);
  const cursor = inicial.siguiente_cursor;
  const alterado = `${cursor[0] === 'a' ? 'b' : 'a'}${cursor.slice(1)}`;
  for (const [token, ruta, valor] of [
    [dueno.tokens.access_token, 'bootstrap', alterado],
    [otra.tokens.access_token, 'bootstrap', cursor],
    [vendedor.token, 'bootstrap', cursor],
    [dueno.tokens.access_token, 'pull', cursor],
  ]) {
    const respuesta = await solicitar(token, /** @type {'bootstrap'|'pull'} */ (ruta), {
      cursor: valor,
    });
    assert.equal(respuesta.status, 409);
    const error = await respuesta.json();
    assert.equal(error.code, 'ESTADO_INVALIDO');
    assert.equal(JSON.stringify(error).includes(cursor), false);
  }
  const completa = await descargar(dueno.tokens.access_token);
  assert.equal(
    (await solicitar(dueno.tokens.access_token, 'bootstrap', { cursor: completa.cursor })).status,
    409,
  );
});

test('renovar el JWT no invalida el checkpoint de la misma persona y membresía', async () => {
  const dueno = await iniciar();
  const inicial = await descargar(dueno.tokens.access_token);
  const refresh = await post(
    'refresh',
    { refresh_token: dueno.tokens.refresh_token },
    { 'X-Client': 'native' },
  );
  assert.equal(refresh.status, 200);
  const tokens = await refresh.json();
  await pagina(tokens.access_token, 'pull', { cursor: inicial.cursor });
  assert.equal((await solicitar(dueno.tokens.access_token)).status, 401);
});

test('sin capacidad no se descargan clientes; cambios de derechos invalidan checkpoints y no se codifican planes', async () => {
  const dueno = await iniciar();
  await sembrar(dueno, 1);
  const inicial = await descargar(dueno.tokens.access_token);
  await enEmpresa(dueno.cuenta.id, async () => {
    await cliente.query(
      `INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor)
      SELECT empresa_id,id,'capacidad','crm',0 FROM suscripcion WHERE empresa_id=$1`,
      [dueno.cuenta.id],
    );
  });
  assert.equal(
    (await solicitar(dueno.tokens.access_token, 'pull', { cursor: inicial.cursor })).status,
    409,
  );
  const vacia = await pagina(dueno.tokens.access_token);
  assert.deepEqual(vacia.cambios, []);
  assert.ok('entidades' in vacia);
  assert.deepEqual(vacia.entidades, []);
  assert.ok(vacia.cursor);
  assert.equal(vacia.siguiente_cursor, null);
});

test('la suscripción vencida permite lectura; cancelada permite solo exportación', async () => {
  const dueno = await iniciar();
  await sembrar(dueno, 1);
  await enEmpresa(dueno.cuenta.id, async () => {
    await cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [
      dueno.cuenta.id,
    ]);
  });
  await pagina(dueno.tokens.access_token);
  await enEmpresa(dueno.cuenta.id, async () => {
    await cliente.query("UPDATE suscripcion SET estado='cancelada' WHERE empresa_id=$1", [
      dueno.cuenta.id,
    ]);
  });
  for (const ruta of /** @type {const} */ (['bootstrap', 'pull']))
    assert.equal((await solicitar(dueno.tokens.access_token, ruta)).status, 403);
});

test('ambas lecturas exigen sesión vigente, versión admitida y consulta estricta', async () => {
  const dueno = await iniciar();
  for (const ruta of /** @type {const} */ (['bootstrap', 'pull'])) {
    assert.equal((await solicitar('', ruta)).status, 401);
    for (const consulta of [
      { limit: '51' },
      { limit: '0' },
      { limit: '1.5' },
      { empresa_id: crearId() },
      { cursor: 'x'.repeat(2049) },
    ])
      assert.equal((await solicitar(dueno.tokens.access_token, ruta, consulta)).status, 400);
    app.get(ConfigService).set('MIN_APP_VERSION', '1.0.0');
    assert.equal((await solicitar(dueno.tokens.access_token, ruta)).status, 426);
    app.get(ConfigService).set('MIN_APP_VERSION', '0.0.0');
  }
  await enEmpresa(dueno.cuenta.id, async () => {
    await cliente.query('UPDATE sesion SET revocada_en=clock_timestamp() WHERE empresa_id=$1', [
      dueno.cuenta.id,
    ]);
  });
  for (const ruta of /** @type {const} */ (['bootstrap', 'pull']))
    assert.equal((await solicitar(dueno.tokens.access_token, ruta)).status, 401);
});
