import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {
  app,
  cliente,
  cuentaVerificada,
  empresaDelCorreo,
  origen,
  post,
  proveedoresPrueba,
} from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import {
  authAccesoRespuestaSchema,
  crearId,
  productoRespuestaSchema,
} from '../packages/shared/dist/index.js';

const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/src/archivos/storage.service.js')} */
const { StorageService } = requireApi('./dist/archivos/storage.service.js');
/** @type {typeof import('../apps/api/src/archivos/disco-storage.service.js')} */
const { DiscoStorageService } = requireApi('./dist/archivos/disco-storage.service.js');
/** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
const { BitacoraService } = requireApi('./dist/common/bitacora.service.js');
/** @type {typeof import('../apps/api/src/productos/productos.service.js')} */
const { ProductosService } = requireApi('./dist/productos/productos.service.js');
/** @type {typeof import('../apps/api/node_modules/@nestjs/config/index.js')} */
const { ConfigService } = requireApi('@nestjs/config');
/** @type {typeof import('../apps/api/src/config/entorno.js')} */
const { validarEntorno } = requireApi('./dist/config/entorno.js');
/** @type {typeof import('../apps/api/src/common/prisma.js')} */
const { PrismaService } = requireApi('./dist/common/prisma.js');
/** @type {InstanceType<typeof DiscoStorageService>} */
let storage;
let directorio = '';
let escrituras = 0;
let fallarEscritura = 0;
/** @type {InstanceType<typeof StorageService>} */
const proxyStorage = {
  guardar: async (empresa, bytes) => {
    escrituras++;
    if (escrituras === fallarEscritura) throw new Error('Fallo sintético de disco.');
    return storage.guardar(empresa, bytes);
  },
  leer: (empresa, clave) => storage.leer(empresa, clave),
  eliminar: (empresa, clave) => storage.eliminar(empresa, clave),
  candidatosParaLimpieza: (fecha) => storage.candidatosParaLimpieza(fecha),
};
proveedoresPrueba.set(StorageService, proxyStorage);
beforeEach(async () => {
  const base = path.join(RAIZ_REPOSITORIO, 'tmp');
  await fs.mkdir(base, { recursive: true });
  directorio = await fs.mkdtemp(path.join(base, 'producto-imagen-prueba-'));
  storage = new DiscoStorageService(new ConfigService(validarEntorno({ STORAGE_DIR: directorio })));
  escrituras = 0;
  fallarEscritura = 0;
});
afterEach(async () => {
  const relativa = path.relative(path.join(RAIZ_REPOSITORIO, 'tmp'), directorio);
  assert.ok(relativa && !relativa.startsWith('..') && !path.isAbsolute(relativa));
  await fs.rm(directorio, { recursive: true, force: true });
});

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

/** @param {'dueno'|'vendedor'|'caja_almacen'|'contador'} rol */
async function iniciar(rol = 'dueno') {
  const datos = await cuentaVerificada();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  await sql(cuenta.id, async () => {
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
  const respuesta = await post(
    'login',
    { correo: datos.correo, password: datos.password },
    { 'X-Client': 'native' },
  );
  assert.equal(respuesta.status, 200);
  return { cuenta, datos, tokens: authAccesoRespuestaSchema.parse(await respuesta.json()) };
}
/** @param {string} ruta @param {string} token @param {RequestInit} opciones */
function peticion(ruta, token, opciones = {}) {
  return fetch(`${origen.replace(/\/auth$/, '')}/${ruta}`, {
    ...opciones,
    headers: { Authorization: `Bearer ${token}`, ...opciones.headers },
  });
}
/** @param {Awaited<ReturnType<typeof iniciar>>} usuario */
async function crear(usuario) {
  const ids = await cliente.query(
    "SELECT (SELECT id FROM unidad_medida ORDER BY id LIMIT 1)::text unidad,(SELECT id FROM impuesto WHERE empresa_id IS NULL AND clave='iva_16')::text impuesto",
  );
  const respuesta = await peticion('productos', usuario.tokens.access_token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tipo: 'producto',
      nombre: 'Producto sintético',
      unidad_id: ids.rows[0].unidad,
      impuesto_id: ids.rows[0].impuesto,
      precio_venta: '1',
      precio_incluye_iva: false,
      controla_inventario: false,
      activo: true,
    }),
  });
  assert.equal(respuesta.status, 201);
  return productoRespuestaSchema.parse(await respuesta.json());
}
async function png() {
  return sharp({ create: { width: 1200, height: 600, channels: 3, background: '#1b4965' } })
    .png()
    .withExif({ IFD0: { Artist: 'nombre-privado-sintetico' } })
    .toBuffer();
}
/** @param {Awaited<ReturnType<typeof iniciar>>} usuario @param {{id:string;version:number}} producto @param {Buffer|undefined} bytes @param {Record<string,string>} campos */
async function cargar(usuario, producto, bytes = undefined, campos = {}) {
  const formulario = new FormData();
  formulario.set('version', String(producto.version));
  for (const [campo, valor] of Object.entries(campos)) formulario.set(campo, valor);
  const imagen = bytes ?? (await png());
  formulario.set(
    'imagen',
    new Blob([new Uint8Array(imagen)], { type: 'application/octet-stream' }),
    'nombre-privado-sintetico.exe',
  );
  return peticion(`productos/${producto.id}/imagen`, usuario.tokens.access_token, {
    method: 'POST',
    body: formulario,
  });
}
/** @param {Response} respuesta @param {number} estado @param {string} codigo */
async function error(respuesta, estado, codigo) {
  assert.equal(respuesta.status, estado);
  const cuerpo = await respuesta.json();
  assert.equal(cuerpo.code, codigo);
  assert.equal(JSON.stringify(cuerpo).includes('nombre-privado-sintetico'), false);
  return cuerpo;
}
/** @param {Awaited<ReturnType<typeof iniciar>>} usuario @param {string} id */
async function archivo(usuario, id) {
  const resultado = await sql(usuario.cuenta.id, () =>
    cliente.query('SELECT * FROM archivo WHERE id=$1', [id]),
  );
  assert.equal(resultado.rowCount, 1);
  return resultado.rows[0];
}
/** @param {Awaited<ReturnType<typeof iniciar>>} usuario @param {string} id */
async function detalle(usuario, id) {
  const r = await peticion(`productos/${id}`, usuario.tokens.access_token);
  assert.equal(r.status, 200);
  return productoRespuestaSchema.parse(await r.json());
}

test('carga bytes verificados, guarda ambos WebP y consulta variantes privadas sin metadatos ni rutas', async () => {
  const usuario = await iniciar();
  const producto = await crear(usuario);
  const r = await cargar(usuario, producto);
  assert.equal(r.status, 201);
  const guardado = productoRespuestaSchema.parse(await r.json());
  assert.equal(guardado.version, producto.version + 1);
  assert.ok(guardado.imagen_archivo_id);
  const fila = await archivo(usuario, guardado.imagen_archivo_id);
  assert.equal(fila.nombre_original, 'producto.webp');
  assert.equal(fila.mime, 'image/webp');
  for (const variante of ['imagen', 'miniatura']) {
    const respuesta = await peticion(
      `productos/${producto.id}/imagen?variante=${variante}`,
      usuario.tokens.access_token,
    );
    assert.equal(respuesta.status, 200);
    assert.equal(respuesta.headers.get('cache-control'), 'no-store');
    assert.equal(respuesta.headers.get('content-type'), 'image/webp');
    assert.equal(respuesta.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(respuesta.headers.get('content-disposition'), 'inline; filename="producto.webp"');
    const bytes = Buffer.from(await respuesta.arrayBuffer());
    const meta = await sharp(bytes).metadata();
    assert.ok(meta.width <= (variante === 'imagen' ? 1024 : 200));
    assert.equal(meta.exif, undefined);
    assert.equal(bytes.includes(Buffer.from('nombre-privado-sintetico')), false);
    assert.equal(
      createHash('sha256').update(bytes).digest('hex'),
      variante === 'imagen' ? fila.sha256 : fila.miniatura_sha256,
    );
  }
  const uso = await peticion('empresa/suscripcion', usuario.tokens.access_token);
  const total = BigInt(fila.tamano_bytes) + BigInt(fila.miniatura_tamano_bytes);
  assert.equal(
    (await uso.json()).limites.archivos_mb.usado,
    `0.${total.toString().padStart(6, '0')}`,
  );
  const eventos = await sql(usuario.cuenta.id, () =>
    cliente.query(
      "SELECT cambios::text FROM bitacora_auditoria WHERE entidad_id=$1 AND accion='actualizar'",
      [producto.id],
    ),
  );
  assert.equal(eventos.rowCount, 1);
  assert.equal(JSON.stringify(eventos.rows).includes('nombre-privado-sintetico'), false);
});

for (const rol of /** @type {const} */ (['dueno', 'vendedor', 'caja_almacen', 'contador']))
  test(`imagen aplica permisos actuales para ${rol}`, async () => {
    const usuario = await iniciar();
    const producto = await crear(usuario);
    const guardado = productoRespuestaSchema.parse(await (await cargar(usuario, producto)).json());
    await sql(usuario.cuenta.id, async () => {
      if (rol === 'contador')
        await cliente.query(
          "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='negocio') WHERE empresa_id=$1",
          [usuario.cuenta.id],
        );
      await cliente.query(
        'UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave=$2) WHERE id=$1',
        [usuario.cuenta.membresia_id, rol],
      );
    });
    const acceso = await post(
      'login',
      { correo: usuario.datos.correo, password: usuario.datos.password },
      { 'X-Client': 'native' },
    );
    assert.equal(acceso.status, 200);
    usuario.tokens = authAccesoRespuestaSchema.parse(await acceso.json());
    assert.equal(
      (await peticion(`productos/${producto.id}/imagen`, usuario.tokens.access_token)).status,
      200,
    );
    const escritura = await cargar(usuario, guardado);
    if (rol === 'dueno' || rol === 'caja_almacen') {
      assert.equal(escritura.status, 201);
      const cuerpo = productoRespuestaSchema.parse(await escritura.json());
      assert.equal('costo' in cuerpo, rol === 'dueno');
    } else await error(escritura, 403, 'SIN_PERMISO');
  });

test('dos empresas no consultan ni cambian imágenes ajenas y las cabeceras no cambian la sesión', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const producto = await crear(b);
  await cargar(b, producto);
  await error(
    await peticion(`productos/${producto.id}/imagen`, a.tokens.access_token, {
      headers: { 'X-Empresa': b.cuenta.id },
    }),
    404,
    'NO_ENCONTRADO',
  );
  await error(await cargar(a, producto), 404, 'NO_ENCONTRADO');
  const respuesta = await cargar(a, { id: crearId(), version: 1 }, undefined, {
    empresa_id: b.cuenta.id,
  });
  await error(respuesta, 400, 'VALIDACION');
});

test('multipart rechaza campos o archivos adicionales, versiones no canónicas y archivos ausentes', async () => {
  const usuario = await iniciar();
  const producto = await crear(usuario);
  for (const version of ['0', '01', '1.0', '1e2', '2147483648'])
    await error(await cargar(usuario, producto, undefined, { version }), 400, 'VALIDACION');
  const extra = new FormData();
  extra.set('version', '1');
  extra.set('otro', 'dato');
  extra.set('imagen', new Blob([new Uint8Array(await png())]), 'imagen.png');
  await error(
    await peticion(`productos/${producto.id}/imagen`, usuario.tokens.access_token, {
      method: 'POST',
      body: extra,
    }),
    400,
    'VALIDACION',
  );
  const duplicado = new FormData();
  duplicado.set('version', '1');
  duplicado.append('imagen', new Blob(['dato']), 'uno.png');
  duplicado.append('imagen', new Blob(['dato']), 'dos.png');
  await error(
    await peticion(`productos/${producto.id}/imagen`, usuario.tokens.access_token, {
      method: 'POST',
      body: duplicado,
    }),
    400,
    'VALIDACION',
  );
  const ausente = new FormData();
  ausente.set('version', '1');
  await error(
    await peticion(`productos/${producto.id}/imagen`, usuario.tokens.access_token, {
      method: 'POST',
      body: ausente,
    }),
    400,
    'VALIDACION',
  );
  await error(
    await peticion(`productos/${producto.id}/imagen`, usuario.tokens.access_token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"version":1}',
    }),
    415,
    'VALIDACION',
  );
  assert.equal(escrituras, 0);
});

test('valida tipo real, corrupción y 5 MiB sin guardar bytes del cliente', async () => {
  const usuario = await iniciar();
  const producto = await crear(usuario);
  await error(
    await cargar(usuario, producto, Buffer.from('<svg width="2" height="2"></svg>')),
    415,
    'VALIDACION',
  );
  const imagen = await png();
  await error(
    await cargar(usuario, producto, imagen.subarray(0, Math.floor(imagen.length / 2))),
    400,
    'VALIDACION',
  );
  await error(
    await cargar(usuario, producto, Buffer.alloc(5 * 1024 * 1024 + 1)),
    413,
    'VALIDACION',
  );
  assert.equal(escrituras, 0);
  assert.equal((await detalle(usuario, producto.id)).version, 1);
});

test('dos reemplazos con la misma versión confirman solo uno', async () => {
  const usuario = await iniciar();
  const producto = await crear(usuario);
  const respuestas = await Promise.all([cargar(usuario, producto), cargar(usuario, producto)]);
  assert.deepEqual(respuestas.map((r) => r.status).sort(), [201, 409]);
  assert.equal((await detalle(usuario, producto.id)).version, 2);
  assert.equal(escrituras, 2);
});

test('reemplazo libera cuota anterior y PATCH o DELETE retiran referencia y metadatos juntos', async () => {
  const usuario = await iniciar();
  const producto = await crear(usuario);
  const primero = productoRespuestaSchema.parse(await (await cargar(usuario, producto)).json());
  assert.ok(primero.imagen_archivo_id);
  const segundo = productoRespuestaSchema.parse(await (await cargar(usuario, primero)).json());
  assert.notEqual(segundo.imagen_archivo_id, primero.imagen_archivo_id);
  const anterior = await archivo(usuario, primero.imagen_archivo_id);
  assert.ok(anterior.eliminado_en);
  await storage.leer(usuario.cuenta.id, anterior.ruta_storage);
  const limpiar = await peticion(`productos/${producto.id}`, usuario.tokens.access_token, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ version: segundo.version, imagen_archivo_id: null }),
  });
  assert.equal(limpiar.status, 200);
  const limpio = productoRespuestaSchema.parse(await limpiar.json());
  assert.equal(limpio.imagen_archivo_id, null);
  assert.ok((await archivo(usuario, String(segundo.imagen_archivo_id))).eliminado_en);
  const tercero = productoRespuestaSchema.parse(await (await cargar(usuario, limpio)).json());
  const borrar = await peticion(`productos/${producto.id}`, usuario.tokens.access_token, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ version: tercero.version }),
  });
  assert.equal(borrar.status, 200);
  assert.ok((await archivo(usuario, String(tercero.imagen_archivo_id))).eliminado_en);
  const uso = await (await peticion('empresa/suscripcion', usuario.tokens.access_token)).json();
  assert.equal(uso.limites.archivos_mb.usado, '0.000000');
  await error(
    await peticion(`productos/${producto.id}/imagen`, usuario.tokens.access_token),
    404,
    'NO_ENCONTRADO',
  );
});

test('un fallo de auditoría posterior revierte asociación y cuota conservando el archivo anterior', async () => {
  const usuario = await iniciar();
  const producto = await crear(usuario);
  const primero = productoRespuestaSchema.parse(await (await cargar(usuario, producto)).json());
  assert.ok(primero.imagen_archivo_id);
  const bitacora = app.get(BitacoraService);
  const original = bitacora.registrar;
  bitacora.registrar = () => {
    throw new Error('Fallo sintético de auditoría.');
  };
  try {
    await error(await cargar(usuario, primero), 500, 'ERROR_INTERNO');
  } finally {
    bitacora.registrar = original;
  }
  const vigente = await detalle(usuario, producto.id);
  assert.equal(vigente.imagen_archivo_id, primero.imagen_archivo_id);
  assert.equal(vigente.version, primero.version);
  const anterior = await archivo(usuario, primero.imagen_archivo_id);
  assert.equal(anterior.eliminado_en, null);
  await storage.leer(usuario.cuenta.id, anterior.ruta_storage);
});

test('un fallo de serialización revierte la imagen y deja objetos sin referencia para mantenimiento', async () => {
  const usuario = await iniciar();
  const producto = await crear(usuario);
  const servicio = app.get(ProductosService);
  const original = servicio.consultar;
  servicio.consultar = async () =>
    /** @type {Awaited<ReturnType<typeof original>>} */ (
      /** @type {unknown} */ ({ id: 'inválido' })
    );
  try {
    await error(await cargar(usuario, producto), 500, 'ERROR_INTERNO');
  } finally {
    servicio.consultar = original;
  }
  assert.equal((await detalle(usuario, producto.id)).imagen_archivo_id, null);
  const archivos = await sql(usuario.cuenta.id, () =>
    cliente.query('SELECT id FROM archivo WHERE empresa_id=$1', [usuario.cuenta.id]),
  );
  assert.equal(archivos.rowCount, 0);
  assert.equal((await fs.readdir(path.join(directorio, usuario.cuenta.id))).length, 2);
});

test('un fallo de disco tras el principal revierte datos y no retira el archivo anterior', async () => {
  const usuario = await iniciar();
  const producto = await crear(usuario);
  const primero = productoRespuestaSchema.parse(await (await cargar(usuario, producto)).json());
  assert.ok(primero.imagen_archivo_id);
  fallarEscritura = escrituras + 2;
  await error(await cargar(usuario, primero), 500, 'ERROR_INTERNO');
  assert.equal((await detalle(usuario, producto.id)).imagen_archivo_id, primero.imagen_archivo_id);
  assert.equal((await archivo(usuario, primero.imagen_archivo_id)).eliminado_en, null);
});

test('lectura verifica hash y tamaño y responde sin datos internos ante archivo faltante o alterado', async () => {
  const usuario = await iniciar();
  const producto = await crear(usuario);
  const guardado = productoRespuestaSchema.parse(await (await cargar(usuario, producto)).json());
  assert.ok(guardado.imagen_archivo_id);
  const fila = await archivo(usuario, guardado.imagen_archivo_id);
  const ruta = path.join(directorio, fila.ruta_storage);
  const original = await fs.readFile(ruta);
  const cambiado = Buffer.from(original);
  cambiado[cambiado.length - 1] = (cambiado[cambiado.length - 1] ?? 0) ^ 1;
  await fs.writeFile(ruta, cambiado);
  await error(
    await peticion(`productos/${producto.id}/imagen`, usuario.tokens.access_token),
    500,
    'ERROR_INTERNO',
  );
  await fs.unlink(ruta);
  await error(
    await peticion(`productos/${producto.id}/imagen`, usuario.tokens.access_token),
    404,
    'NO_ENCONTRADO',
  );
});

/** @param {Awaited<ReturnType<typeof iniciar>>} usuario @param {number} limite @param {bigint} relleno */
async function cupo(usuario, limite, relleno = 0n) {
  await sql(usuario.cuenta.id, async () => {
    await cliente.query(
      `INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor)
      SELECT empresa_id,id,'limite','archivos_mb',$2 FROM suscripcion WHERE empresa_id=$1`,
      [usuario.cuenta.id, limite],
    );
    if (relleno > 0n)
      await cliente.query(
        `INSERT INTO archivo(empresa_id,categoria,nombre_original,mime,tamano_bytes,sha256,ruta_storage)
      VALUES($1,'pdf','relleno-sintetico.pdf','application/pdf',$2,$3,'pruebas/sin-archivo')`,
        [usuario.cuenta.id, relleno.toString(), '0'.repeat(64)],
      );
  });
}

test('cuota cero rechaza antes de escribir y conserva la imagen anterior al reducir el plan', async () => {
  const usuario = await iniciar();
  const producto = await crear(usuario);
  const primero = productoRespuestaSchema.parse(await (await cargar(usuario, producto)).json());
  await cupo(usuario, 0);
  const antes = escrituras;
  const problema = await error(await cargar(usuario, primero), 403, 'LIMITE_DEL_PLAN');
  assert.equal(problema.limite, 'archivos_mb');
  assert.equal(problema.maximo, 0);
  assert.equal(escrituras, antes);
  assert.equal((await detalle(usuario, producto.id)).imagen_archivo_id, primero.imagen_archivo_id);
  assert.equal(
    (await peticion(`productos/${producto.id}/imagen`, usuario.tokens.access_token)).status,
    200,
  );
});

test('reemplaza al alcanzar el límite sin cobrar dos veces el archivo retirado', async () => {
  const usuario = await iniciar();
  const producto = await crear(usuario);
  const primero = productoRespuestaSchema.parse(await (await cargar(usuario, producto)).json());
  assert.ok(primero.imagen_archivo_id);
  const fila = await archivo(usuario, primero.imagen_archivo_id);
  const total = BigInt(fila.tamano_bytes) + BigInt(fila.miniatura_tamano_bytes);
  await cupo(usuario, 1, 1_000_000n - total);
  const r = await cargar(usuario, primero);
  assert.equal(r.status, 201);
  const uso = await (await peticion('empresa/suscripcion', usuario.tokens.access_token)).json();
  assert.equal(uso.limites.archivos_mb.usado, '1.000000');
});

test('dos productos compiten por el último cupo de bytes y solo una imagen se asocia', async () => {
  const usuario = await iniciar();
  const a = await crear(usuario);
  const b = await crear(usuario);
  const inicial = productoRespuestaSchema.parse(await (await cargar(usuario, a)).json());
  assert.ok(inicial.imagen_archivo_id);
  const fila = await archivo(usuario, inicial.imagen_archivo_id);
  const total = BigInt(fila.tamano_bytes) + BigInt(fila.miniatura_tamano_bytes);
  const r = await peticion(`productos/${a.id}`, usuario.tokens.access_token, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ version: inicial.version, imagen_archivo_id: null }),
  });
  assert.equal(r.status, 200);
  const limpio = productoRespuestaSchema.parse(await r.json());
  await cupo(usuario, 1, 1_000_000n - total);
  const respuestas = await Promise.all([cargar(usuario, limpio), cargar(usuario, b)]);
  assert.deepEqual(respuestas.map((r) => r.status).sort(), [201, 403]);
  const archivos = await sql(usuario.cuenta.id, () =>
    cliente.query(
      "SELECT count(*)::int AS total FROM archivo WHERE empresa_id=$1 AND categoria='producto' AND eliminado_en IS NULL",
      [usuario.cuenta.id],
    ),
  );
  assert.equal(archivos.rows[0].total, 1);
});

test('sesión revocada y ausencia de JWT bloquean carga y lectura', async () => {
  const usuario = await iniciar();
  const producto = await crear(usuario);
  const guardado = productoRespuestaSchema.parse(await (await cargar(usuario, producto)).json());
  const logout = await post(
    'logout',
    { refresh_token: usuario.tokens.refresh_token },
    { 'X-Client': 'native' },
  );
  assert.equal(logout.status, 200);
  await error(
    await peticion(`productos/${producto.id}/imagen`, usuario.tokens.access_token),
    401,
    'NO_AUTENTICADO',
  );
  await error(await cargar(usuario, guardado), 401, 'NO_AUTENTICADO');
  await error(await peticion(`productos/${producto.id}/imagen`, ''), 401, 'NO_AUTENTICADO');
});

test('vencida permite leer, cancelada bloquea imagen y ninguna permite cargar', async () => {
  const usuario = await iniciar();
  const producto = await crear(usuario);
  const guardado = productoRespuestaSchema.parse(await (await cargar(usuario, producto)).json());
  await sql(usuario.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [
      usuario.cuenta.id,
    ]),
  );
  assert.equal(
    (await peticion(`productos/${producto.id}/imagen`, usuario.tokens.access_token)).status,
    200,
  );
  await error(await cargar(usuario, guardado), 403, 'SIN_PERMISO');
  await sql(usuario.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='cancelada' WHERE empresa_id=$1", [
      usuario.cuenta.id,
    ]),
  );
  await error(
    await peticion(`productos/${producto.id}/imagen`, usuario.tokens.access_token),
    403,
    'SIN_PERMISO',
  );
  await error(await cargar(usuario, guardado), 403, 'SIN_PERMISO');
});

test('sin módulos del catálogo se bloquea lectura y carga de imagen', async () => {
  const usuario = await iniciar();
  const producto = await crear(usuario);
  const guardado = productoRespuestaSchema.parse(await (await cargar(usuario, producto)).json());
  await sql(usuario.cuenta.id, () =>
    cliente.query(
      `INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor)
    SELECT empresa_id,id,'capacidad','crm',0 FROM suscripcion WHERE empresa_id=$1`,
      [usuario.cuenta.id],
    ),
  );
  await error(
    await peticion(`productos/${producto.id}/imagen`, usuario.tokens.access_token),
    403,
    'CAPACIDAD_NO_DISPONIBLE',
  );
  await error(await cargar(usuario, guardado), 403, 'CAPACIDAD_NO_DISPONIBLE');
});

test('una referencia compartida conserva cuota y lectura al retirar la imagen de otro producto', async () => {
  const usuario = await iniciar();
  const a = await crear(usuario);
  const b = await crear(usuario);
  const guardado = productoRespuestaSchema.parse(await (await cargar(usuario, a)).json());
  assert.ok(guardado.imagen_archivo_id);
  await sql(usuario.cuenta.id, () =>
    cliente.query('UPDATE producto SET imagen_archivo_id=$2 WHERE empresa_id=$1 AND id=$3', [
      usuario.cuenta.id,
      guardado.imagen_archivo_id,
      b.id,
    ]),
  );
  const r = await peticion(`productos/${a.id}`, usuario.tokens.access_token, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ version: guardado.version, imagen_archivo_id: null }),
  });
  assert.equal(r.status, 200);
  assert.equal((await archivo(usuario, guardado.imagen_archivo_id)).eliminado_en, null);
  assert.equal(
    (await peticion(`productos/${b.id}/imagen`, usuario.tokens.access_token)).status,
    200,
  );
});

test('un COMMIT confirmado cuya respuesta falla conserva el archivo realmente asociado', async () => {
  const usuario = await iniciar();
  const producto = await crear(usuario);
  const conexion = app.get(PrismaService).cliente;
  const transaccion = conexion.$transaction.bind(conexion);
  Object.defineProperty(conexion, '$transaction', {
    configurable: true,
    value: /** @param {unknown[]} argumentos */ async (...argumentos) => {
      const resultado = await Reflect.apply(transaccion, conexion, argumentos);
      throw new Error(`Fallo sintético después de confirmar ${Boolean(resultado)}.`);
    },
  });
  try {
    await error(await cargar(usuario, producto), 500, 'ERROR_INTERNO');
  } finally {
    Object.defineProperty(conexion, '$transaction', { configurable: true, value: transaccion });
  }
  const vigente = await detalle(usuario, producto.id);
  assert.ok(vigente.imagen_archivo_id);
  assert.equal(vigente.version, 2);
  assert.equal(
    (await peticion(`productos/${producto.id}/imagen`, usuario.tokens.access_token)).status,
    200,
  );
});

test('OpenAPI documenta multipart estricto y lectura binaria autenticada', () => {
  /** @type {typeof import('../apps/api/node_modules/@nestjs/swagger/dist/index.js')} */
  const { SwaggerModule, DocumentBuilder } = requireApi('@nestjs/swagger');
  const { cleanupOpenApiDoc } = requireApi('nestjs-zod');
  /** @type {ReturnType<typeof SwaggerModule.createDocument>} */
  const documento = cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build()),
  );
  const ruta = documento.paths['/api/v1/productos/{id}/imagen'];
  assert.ok(ruta?.post && ruta.get);
  const cuerpo =
    /** @type {import('../apps/api/node_modules/@nestjs/swagger/dist/interfaces/open-api-spec.interface.js').RequestBodyObject} */ (
      ruta.post.requestBody
    );
  assert.ok(cuerpo.content['multipart/form-data']);
  const schema = cuerpo.content['multipart/form-data'].schema;
  assert.ok(schema && 'properties' in schema);
  assert.deepEqual(schema.required, ['version', 'imagen']);
  assert.ok(ruta.post.security?.some((s) => s.bearer));
  assert.ok(ruta.get.security?.some((s) => s.bearer));
  assert.ok(
    /** @type {import('../apps/api/node_modules/@nestjs/swagger/dist/interfaces/open-api-spec.interface.js').ResponseObject} */ (
      ruta.get.responses['200']
    ).content?.['image/webp'],
  );
});

test('admite 5 MiB exactos y rechaza multipart mal formado y consultas con rutas arbitrarias', async () => {
  const usuario = await iniciar();
  const producto = await crear(usuario);
  const base = await png();
  const entrada = Buffer.concat([base, Buffer.alloc(5 * 1024 * 1024 - base.length)]);
  const r = await cargar(usuario, producto, entrada);
  assert.equal(r.status, 201);
  await error(
    await peticion(`productos/${producto.id}/imagen?ruta=../otro`, usuario.tokens.access_token),
    400,
    'VALIDACION',
  );
  await error(
    await peticion(
      `productos/${producto.id}/imagen?variante=original`,
      usuario.tokens.access_token,
    ),
    400,
    'VALIDACION',
  );
  await error(
    await peticion(`productos/${producto.id}/imagen`, usuario.tokens.access_token, {
      method: 'POST',
      headers: { 'Content-Type': 'multipart/form-data' },
      body: 'sin límite multipart',
    }),
    400,
    'VALIDACION',
  );
});

test('limpiar imagen y reemplazarla con la misma versión se coordinan sin bloquearse', async () => {
  const usuario = await iniciar();
  const producto = await crear(usuario);
  const primero = productoRespuestaSchema.parse(await (await cargar(usuario, producto)).json());
  assert.ok(primero.imagen_archivo_id);
  const respuestas = await Promise.all([
    cargar(usuario, primero),
    peticion(`productos/${producto.id}`, usuario.tokens.access_token, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: primero.version, imagen_archivo_id: null }),
    }),
  ]);
  assert.equal(respuestas.filter((r) => r.status === 409).length, 1);
  assert.equal(respuestas.filter((r) => r.status === 200 || r.status === 201).length, 1);
  const vigente = await detalle(usuario, producto.id);
  assert.equal(vigente.version, 3);
  assert.ok((await archivo(usuario, primero.imagen_archivo_id)).eliminado_en);
  const r = await peticion(`productos/${producto.id}/imagen`, usuario.tokens.access_token);
  assert.equal(r.status, vigente.imagen_archivo_id ? 200 : 404);
});
