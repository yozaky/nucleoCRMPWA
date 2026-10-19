import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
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
  importacionSchema,
  importacionReporteRespuestaSchema,
  importacionVistaPreviaSchema,
  MAXIMO_ARCHIVO_IMPORTACION,
} from '../packages/shared/dist/index.js';

const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/src/archivos/storage.service.js')} */
const { StorageService } = requireApi('./dist/archivos/storage.service.js');
/** @type {typeof import('../apps/api/src/archivos/disco-storage.service.js')} */
const { DiscoStorageService } = requireApi('./dist/archivos/disco-storage.service.js');
/** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
const { BitacoraService } = requireApi('./dist/common/bitacora.service.js');
/** @type {typeof import('../apps/api/src/planes/contadores-limite.service.js')} */
const { ContadoresLimite } = requireApi('./dist/planes/contadores-limite.service.js');
/** @type {typeof import('../apps/api/src/common/tenant-context.js')} */
const { TenantContext } = requireApi('./dist/common/tenant-context.js');
/** @type {typeof import('../apps/api/src/importaciones/importaciones.service.js')} */
const { ImportacionesService } = requireApi('./dist/importaciones/importaciones.service.js');
/** @type {typeof import('../apps/api/src/importaciones/lector-importacion.js')} */
const { LectorImportacion } = requireApi('./dist/importaciones/lector-importacion.js');
/** @type {typeof import('../apps/api/src/common/prisma.js')} */
const { PrismaService } = requireApi('./dist/common/prisma.js');
/** @type {typeof import('../apps/api/src/jobs/cola-jobs.service.js')} */
const { ColaJobsService } = requireApi('./dist/jobs/cola-jobs.service.js');
/** @type {typeof import('../apps/api/src/importaciones/importaciones.worker.js')} */
const { ImportacionesWorker } = requireApi('./dist/importaciones/importaciones.worker.js');
/** @type {typeof import('../apps/api/src/importaciones/validar-importacion.service.js')} */
const { ValidarImportacionService } = requireApi(
  './dist/importaciones/validar-importacion.service.js',
);
/** @type {typeof import('../apps/api/src/config/entorno.js')} */
const { validarEntorno } = requireApi('./dist/config/entorno.js');
/** @type {typeof import('../apps/api/node_modules/@nestjs/config/index.js')} */
const { ConfigService } = requireApi('@nestjs/config');
/** @type {typeof import('../apps/api/node_modules/exceljs', {with:{'resolution-mode':'require'}})} */
const ExcelJS = requireApi('exceljs');

let directorio = '';
/** @type {InstanceType<typeof DiscoStorageService>} */
let storage;
let escrituras = 0;
let fallarDisco = false;
let fallarLectura = false;
/** @type {InstanceType<typeof StorageService>} */
const proxyStorage = {
  guardar: async (empresa, bytes) => {
    escrituras++;
    if (fallarDisco) throw new Error('Fallo sintético privado de almacenamiento.');
    return storage.guardar(empresa, bytes);
  },
  leer: (empresa, clave) => {
    if (fallarLectura) throw new Error('Fallo sintético privado de lectura.');
    return storage.leer(empresa, clave);
  },
  eliminar: (empresa, clave) => storage.eliminar(empresa, clave),
  candidatosParaLimpieza: (fecha) => storage.candidatosParaLimpieza(fecha),
};
proveedoresPrueba.set(StorageService, proxyStorage);
beforeEach(async () => {
  const base = path.join(RAIZ_REPOSITORIO, 'tmp');
  await fs.mkdir(base, { recursive: true });
  directorio = await fs.mkdtemp(path.join(base, 'importacion-carga-prueba-'));
  storage = new DiscoStorageService(new ConfigService(validarEntorno({ STORAGE_DIR: directorio })));
  escrituras = 0;
  fallarDisco = false;
  fallarLectura = false;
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
/** @param {'dueno'|'vendedor'|'caja_almacen'|'contador'} rol @param {'gratis'|'inicio'|'negocio'|'crece'} plan */
async function iniciar(rol = 'dueno', plan = 'inicio') {
  const datos = await cuentaVerificada();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  await sql(cuenta.id, async () => {
    await cliente.query(
      'UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave=$2) WHERE empresa_id=$1',
      [cuenta.id, rol === 'contador' ? 'negocio' : plan],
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
  return { cuenta, tokens: authAccesoRespuestaSchema.parse(await respuesta.json()) };
}
/** @param {string} ruta @param {string} token @param {RequestInit} opciones */
function peticion(ruta, token, opciones = {}) {
  return fetch(`${origen.replace(/\/auth$/, '')}/${ruta}`, {
    ...opciones,
    headers: { Authorization: `Bearer ${token}`, 'X-App-Version': '0.0.0', ...opciones.headers },
  });
}
const csv = Buffer.from('Nombre,Correo\nCliente sintético,cliente@ejemplo.invalid\n');
/** @typedef {{tipo?:string;mapeo?:string;contenido?:Buffer;extras?:[string,string][];sinArchivo?:boolean;otroArchivo?:boolean;campoArchivo?:string;headers?:Record<string,string>}} OpcionesCarga */
/** @param {Awaited<ReturnType<typeof iniciar>>} usuario @param {OpcionesCarga} opciones */
function cargar(usuario, opciones = {}) {
  const formulario = new FormData();
  formulario.set('tipo', opciones.tipo ?? 'clientes');
  formulario.set('mapeo_columnas', opciones.mapeo ?? '{"Nombre":"nombre","Correo":"correo"}');
  for (const [campo, valor] of opciones.extras ?? []) formulario.append(campo, valor);
  if (!opciones.sinArchivo)
    formulario.set(
      opciones.campoArchivo ?? 'archivo',
      new Blob([new Uint8Array(opciones.contenido ?? csv)], { type: 'application/octet-stream' }),
      'nombre-privado-sintetico.exe',
    );
  if (opciones.otroArchivo)
    formulario.append('archivo', new Blob([new Uint8Array(csv)]), 'otro-privado.csv');
  return peticion('importaciones', usuario.tokens.access_token, {
    method: 'POST',
    body: formulario,
    ...(opciones.headers ? { headers: opciones.headers } : {}),
  });
}
/** @param {Response} respuesta @param {number} estado @param {string} codigo */
async function error(respuesta, estado, codigo) {
  assert.equal(respuesta.status, estado);
  const cuerpo = await respuesta.json();
  assert.equal(cuerpo.code, codigo);
  const texto = JSON.stringify(cuerpo);
  for (const privado of [
    'nombre-privado',
    'cliente@ejemplo.invalid',
    'Fallo sintético privado',
    directorio,
  ])
    assert.equal(texto.includes(privado), false);
  return cuerpo;
}
/** @param {Awaited<ReturnType<typeof iniciar>>} usuario */
function identidad(usuario) {
  return {
    usuario_id: usuario.cuenta.usuario_id,
    empresa_id: usuario.cuenta.id,
    membresia_id: usuario.cuenta.membresia_id,
    rol: /** @type {const} */ ('dueno'),
  };
}
/** @param {Awaited<ReturnType<typeof iniciar>>} usuario */
async function conteos(usuario) {
  return sql(usuario.cuenta.id, async () => {
    const { rows } = await cliente.query(
      "SELECT (SELECT count(*)::int FROM importacion) importaciones,(SELECT count(*)::int FROM archivo) archivos,(SELECT count(*)::int FROM cliente) clientes,(SELECT count(*)::int FROM producto) productos,(SELECT count(*)::int FROM bitacora_auditoria WHERE entidad_tipo='importacion') eventos",
    );
    return rows[0];
  });
}
/** @param {Awaited<ReturnType<typeof iniciar>>} usuario */
async function trabajos(usuario) {
  const r = await cliente.query(
    "SELECT id,name,data,state FROM nucleo_jobs.job WHERE data->>'empresa_id'=$1",
    [usuario.cuenta.id],
  );
  return r.rows;
}
/** @param {Awaited<ReturnType<typeof iniciar>>} usuario @param {string} clave @param {number} valor @param {'limite'|'capacidad'} tipo */
async function ajuste(usuario, clave, valor, tipo = 'capacidad') {
  await sql(usuario.cuenta.id, () =>
    cliente.query(
      "INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor,motivo) SELECT empresa_id,id,$2,$3,$4,'Ajuste sintético de importación' FROM suscripcion WHERE empresa_id=$1",
      [usuario.cuenta.id, tipo, clave, valor],
    ),
  );
}

/** @param {Awaited<ReturnType<typeof iniciar>>} usuario @param {OpcionesCarga} opciones */
async function cargaCreada(usuario, opciones = {}) {
  const r = await cargar(usuario, opciones);
  assert.equal(r.status, 201);
  return importacionSchema.parse(await r.json());
}
/** @param {Awaited<ReturnType<typeof iniciar>>} usuario @param {string} id */
async function estadoImportacion(usuario, id) {
  return sql(usuario.cuenta.id, async () => {
    const r = await cliente.query(
      'SELECT estado,total_filas,filas_ok,filas_error,version FROM importacion WHERE id=$1',
      [id],
    );
    return r.rows[0];
  });
}
/** @param {{empresa_id:string;id:string}} fila @param {boolean} final */
function validar(fila, final = false) {
  return app
    .get(ValidarImportacionService)
    .procesar({ empresa_id: fila.empresa_id, importacion_id: fila.id }, final);
}
/** @param {Awaited<ReturnType<typeof iniciar>>} usuario @param {string} id */
async function esperarValidacion(usuario, id) {
  for (let i = 0; i < 160; i++) {
    const fila = await estadoImportacion(usuario, id);
    const trabajo = await cliente.query('SELECT state FROM nucleo_jobs.job WHERE id=$1', [id]);
    if (fila.estado === 'validada' && trabajo.rows[0]?.state === 'completed') return fila;
    await esperar(50);
  }
  assert.fail('El worker no terminó la validación en el plazo de prueba.');
}

// Primero los consumidores reales: sus trabajos no compiten con los de rechazo de otros casos.
test('el contexto NestJS del worker arranca sin HTTP y consume trabajos de la API', async () => {
  const usuario = await iniciar();
  /** @type {typeof import('../apps/api/src/app.module.js')} */
  const { WorkerModule } = requireApi('./dist/app.module.js');
  /** @type {typeof import('../apps/api/node_modules/@nestjs/testing/index.js')} */
  const { Test } = requireApi('@nestjs/testing');
  const contexto = await Test.createTestingModule({ imports: [WorkerModule] })
    .overrideProvider(ConfigService)
    .useValue(app.get(ConfigService))
    .overrideProvider(StorageService)
    .useValue(proxyStorage)
    .compile();
  try {
    await contexto.init();
    const fila = await cargaCreada(usuario);
    assert.equal((await esperarValidacion(usuario, fila.id)).filas_ok, 1);
  } finally {
    await contexto.close();
  }
});
for (const formato of ['csv', 'xlsx']) {
  test(`flujo HTTP y worker de 200 filas con diez errores en ${formato}, reporte, cuota y aplicación`, async () => {
    const usuario = await iniciar();
    const filas = Array.from({ length: 200 }, (_, i) => [
      i % 20 === 0 ? '' : `Cliente sintético ${i}`,
      `cliente-${i}@ejemplo.invalid`,
    ]);
    let contenido = Buffer.from(
      [['Nombre', 'Correo'], ...filas].map((f) => f.join(',')).join('\n'),
    );
    if (formato === 'xlsx') {
      const libro = new ExcelJS.Workbook();
      libro.addWorksheet('Clientes').addRows([['Nombre', 'Correo'], ...filas]);
      contenido = Buffer.from(await libro.xlsx.writeBuffer());
    }
    const fila = await cargaCreada(usuario, { contenido });
    await new ImportacionesWorker(
      app.get(ColaJobsService),
      app.get(ValidarImportacionService),
    ).onModuleInit();
    const estado = await esperarValidacion(usuario, fila.id);
    assert.deepEqual(estado, {
      estado: 'validada',
      total_filas: 200,
      filas_ok: 190,
      filas_error: 10,
      version: 2,
    });
    const errores = await sql(usuario.cuenta.id, () =>
      cliente.query(
        'SELECT fila,campo,mensaje FROM importacion_error WHERE importacion_id=$1 ORDER BY fila',
        [fila.id],
      ),
    );
    assert.equal(errores.rowCount, 10);
    assert.deepEqual(
      errores.rows.map((e) => e.fila),
      Array.from({ length: 10 }, (_, i) => 2 + i * 20),
    );
    assert.equal(JSON.stringify(errores.rows).includes('@ejemplo.invalid'), false);
    await Promise.all([validar(fila), validar(fila)]);
    assert.deepEqual(await estadoImportacion(usuario, fila.id), estado);
    assert.deepEqual(await conteos(usuario), {
      importaciones: 1,
      archivos: 1,
      clientes: 0,
      productos: 0,
      eventos: 2,
    });
    const token = usuario.tokens.access_token;
    const reporte = importacionReporteRespuestaSchema.parse(
      await (await peticion(`importaciones/${fila.id}/reporte?limit=5`, token)).json(),
    );
    assert.equal(reporte.trabajo, 'terminado');
    assert.equal(reporte.errores.length, 5);
    assert.ok(reporte.siguiente_cursor);
    const segunda = importacionReporteRespuestaSchema.parse(
      await (
        await peticion(
          `importaciones/${fila.id}/reporte?limit=5&cursor=${reporte.siguiente_cursor}`,
          token,
        )
      ).json(),
    );
    assert.equal(segunda.errores.length, 5);
    assert.equal(segunda.siguiente_cursor, null);
    assert.deepEqual(
      [...reporte.errores, ...segunda.errores].map((e) => e.fila),
      errores.rows.map((e) => e.fila),
    );
    const vista = importacionVistaPreviaSchema.parse(
      await (await peticion(`importaciones/${fila.id}/vista-previa`, token)).json(),
    );
    assert.equal(vista.muestra.length, 20);
    assert.equal(vista.muestra[0]?.valores, null);
    assert.equal(vista.muestra[1]?.valores?.['nombre'], 'Cliente sintético 1');
    await ajuste(usuario, 'clientes', 189, 'limite');
    await error(await aplicar(usuario, { id: fila.id, version: 2 }), 403, 'LIMITE_DEL_PLAN');
    assert.equal((await conteos(usuario)).clientes, 0);
    assert.deepEqual(await estadoImportacion(usuario, fila.id), estado);
    await ajuste(usuario, 'clientes', 190, 'limite');
    const aplicada = importacionSchema.parse(
      await (await aplicar(usuario, { id: fila.id, version: 2 })).json(),
    );
    assert.equal(aplicada.estado, 'aplicada');
    assert.deepEqual(
      [aplicada.total_filas, aplicada.filas_ok, aplicada.filas_error],
      [200, 190, 10],
    );
    assert.equal((await aplicar(usuario, { id: fila.id, version: 2 })).status, 200);
    assert.equal((await conteos(usuario)).clientes, 190);
    const final = importacionReporteRespuestaSchema.parse(
      await (await peticion(`importaciones/${fila.id}/reporte`, token)).json(),
    );
    assert.equal(final.importacion.estado, 'aplicada');
    assert.equal(final.errores.length, 10);
  });
}

test('supervisión recupera un trabajo activo interrumpido y el worker lo termina una sola vez', async () => {
  const usuario = await iniciar();
  const fila = await cargaCreada(usuario);
  const cola = await app.get(ColaJobsService).obtener();
  const trabajosActivos = await cola.fetch('importaciones_validar', {
    batchSize: 1,
    includeMetadata: true,
  });
  assert.equal(trabajosActivos[0]?.id, fila.id);
  await cliente.query(
    "UPDATE nucleo_jobs.job SET started_on=now()-interval '5 minutes' WHERE id=$1",
    [fila.id],
  );
  await cola.supervise('importaciones_validar', { reindex: false });
  const recuperado = await cliente.query(
    'SELECT state,retry_count FROM nucleo_jobs.job WHERE id=$1',
    [fila.id],
  );
  assert.equal(recuperado.rows[0].state, 'retry');
  await cliente.query('UPDATE nucleo_jobs.job SET start_after=now() WHERE id=$1', [fila.id]);
  await new ImportacionesWorker(
    app.get(ColaJobsService),
    app.get(ValidarImportacionService),
  ).onModuleInit();
  assert.equal((await esperarValidacion(usuario, fila.id)).version, 2);
});

/** @param {Awaited<ReturnType<typeof iniciar>>} usuario @param {{id:string;version:number}} fila @param {unknown} cuerpo */
function aplicar(usuario, fila, cuerpo = { version: fila.version }) {
  return peticion(`importaciones/${fila.id}/aplicar`, usuario.tokens.access_token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo),
  });
}
/** @param {Awaited<ReturnType<typeof iniciar>>} usuario @param {OpcionesCarga} opciones */
async function cargaValidada(usuario, opciones = {}) {
  const fila = await cargaCreada(usuario, opciones);
  await validar(fila);
  return { ...fila, version: (await estadoImportacion(usuario, fila.id)).version };
}

for (const tipo of /** @type {const} */ (['clientes', 'productos'])) {
  test(`plantilla HTTP de ${tipo} descarga CSV seguro e importable en Inicio`, async () => {
    const usuario = await iniciar();
    const respuesta = await peticion(
      `importaciones/plantillas/${tipo}`,
      usuario.tokens.access_token,
    );
    assert.equal(respuesta.status, 200);
    assert.equal(respuesta.headers.get('content-type'), 'text/csv; charset=utf-8');
    assert.equal(
      respuesta.headers.get('content-disposition'),
      `attachment; filename="plantilla-${tipo}.csv"`,
    );
    assert.equal(respuesta.headers.get('cache-control'), 'no-store');
    assert.equal(respuesta.headers.get('x-content-type-options'), 'nosniff');
    const contenido = Buffer.from(await respuesta.arrayBuffer());
    assert.deepEqual([...contenido.subarray(0, 3)], [239, 187, 191]);
    assert.equal(Number(respuesta.headers.get('content-length')), contenido.length);
    const leido = await app.get(LectorImportacion).leer(contenido);
    for (const fiscal of ['rfc', 'cp_fiscal', 'clave_prod_serv_sat'])
      assert.equal(leido.columnas.includes(fiscal), false);
    const fila = await cargaValidada(usuario, {
      tipo,
      contenido,
      mapeo: JSON.stringify(Object.fromEntries(leido.columnas.map((c) => [c, c]))),
    });
    assert.equal((await estadoImportacion(usuario, fila.id)).filas_ok, 1);
    assert.equal((await aplicar(usuario, fila)).status, 200);
    assert.equal((await conteos(usuario))[tipo], 1);
  });
}

for (const rol of /** @type {const} */ (['vendedor', 'caja_almacen', 'contador'])) {
  test(`${rol} no puede descargar plantillas de importación`, async () => {
    const usuario = await iniciar(rol);
    await error(
      await peticion('importaciones/plantillas/clientes', usuario.tokens.access_token),
      403,
      'SIN_PERMISO',
    );
  });
}
test('plantillas respetan tipo, sesión y capacidades actuales sin datos de empresa', async () => {
  const ruta = 'importaciones/plantillas/clientes';
  await error(await peticion(ruta, ''), 401, 'NO_AUTENTICADO');
  const gratis = await iniciar('dueno', 'gratis');
  await error(await peticion(ruta, gratis.tokens.access_token), 403, 'CAPACIDAD_NO_DISPONIBLE');
  const a = await iniciar('dueno', 'crece');
  const b = await iniciar('dueno', 'crece');
  const descargar = async (usuario = a) => {
    const r = await peticion(ruta, usuario.tokens.access_token);
    assert.equal(r.status, 200);
    return r.text();
  };
  const texto = await descargar();
  assert.ok(texto.includes('cp_fiscal'));
  assert.equal(texto, await descargar(b));
  assert.equal(texto.includes(a.cuenta.id), false);
  await error(
    await peticion('importaciones/plantillas/ventas', a.tokens.access_token),
    400,
    'VALIDACION',
  );
  await ajuste(a, 'importar_excel', 0);
  await error(await peticion(ruta, a.tokens.access_token), 403, 'CAPACIDAD_NO_DISPONIBLE');
});
test('aplica 190 clientes de 200 filas, conserva centavos y autoría, y repetir no duplica', async () => {
  const usuario = await iniciar();
  const contenido = Buffer.from(
    [
      'Nombre,Correo,Crédito,Días',
      ...Array.from(
        { length: 200 },
        (_, i) =>
          `${i % 20 === 0 ? '' : `Cliente sintético ${i}`},cliente-${i}@ejemplo.invalid,12.34,30`,
      ),
    ].join('\n'),
  );
  const fila = await cargaValidada(usuario, {
    contenido,
    mapeo: '{"Nombre":"nombre","Correo":"correo","Crédito":"limite_credito","Días":"dias_credito"}',
  });
  const r = await aplicar(usuario, fila);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const aplicada = importacionSchema.parse(await r.json());
  assert.equal(aplicada.estado, 'aplicada');
  assert.equal(aplicada.version, 3);
  assert.equal(aplicada.filas_ok, 190);
  assert.equal(aplicada.filas_error, 10);
  await sql(usuario.cuenta.id, async () => {
    const clientes = await cliente.query(
      'SELECT origen,limite_credito::text credito,dias_credito,saldo_cache::text saldo,creado_por,actualizado_por,version FROM cliente ORDER BY id',
    );
    assert.equal(clientes.rowCount, 190);
    for (const c of clientes.rows)
      assert.deepEqual(c, {
        origen: 'importacion',
        credito: '12.34',
        dias_credito: 30,
        saldo: '0.00',
        creado_por: usuario.cuenta.membresia_id,
        actualizado_por: usuario.cuenta.membresia_id,
        version: 1,
      });
    const eventos = await cliente.query(
      "SELECT count(*)::int total,count(*) FILTER(WHERE cambios IS NOT NULL)::int con_valores FROM bitacora_auditoria WHERE entidad_tipo='cliente' AND accion='crear'",
    );
    assert.deepEqual(eventos.rows[0], { total: 190, con_valores: 0 });
  });
  const repetidas = await Promise.all([aplicar(usuario, fila), aplicar(usuario, fila)]);
  for (const repetida of repetidas) {
    assert.equal(repetida.status, 200);
    assert.deepEqual(importacionSchema.parse(await repetida.json()), aplicada);
  }
  await validar(fila);
  assert.equal((await conteos(usuario)).clientes, 190);
  assert.equal((await conteos(usuario)).eventos, 3);
});
test('aplica productos válidos con precio, costo y milésimas exactos sin mover inventario', async () => {
  const usuario = await iniciar();
  const contenido = Buffer.from(
    [
      'Nombre,Precio,Costo,Mínimo,Código,Inventario',
      ...Array.from(
        { length: 200 },
        (_, i) =>
          `Producto sintético ${i},${i % 20 === 0 ? '-1' : '19.99'},9.25,1.125,00123-${i},si`,
      ),
    ].join('\n'),
  );
  const fila = await cargaValidada(usuario, {
    tipo: 'productos',
    contenido,
    mapeo:
      '{"Nombre":"nombre","Precio":"precio_venta","Costo":"costo","Mínimo":"stock_minimo","Código":"codigo_barras","Inventario":"controla_inventario"}',
  });
  const r = await aplicar(usuario, fila);
  assert.equal(r.status, 200);
  const resultado = importacionSchema.parse(await r.json());
  assert.equal(resultado.filas_ok, 190);
  assert.equal(resultado.filas_error, 10);
  await sql(usuario.cuenta.id, async () => {
    const productos = await cliente.query(
      'SELECT precio_venta::text precio,costo::text costo,stock_minimo::text minimo,codigo_barras,controla_inventario,creado_por FROM producto',
    );
    assert.equal(productos.rowCount, 190);
    for (const p of productos.rows) {
      assert.equal(p.precio, '19.99');
      assert.equal(p.costo, '9.25');
      assert.equal(p.minimo, '1.125');
      assert.equal(p.controla_inventario, true);
      assert.ok(p.codigo_barras.startsWith('00123-'));
      assert.equal(p.creado_por, usuario.cuenta.membresia_id);
    }
    assert.equal((await cliente.query('SELECT id FROM movimiento_inventario')).rowCount, 0);
    assert.equal((await cliente.query('SELECT producto_id FROM existencia')).rowCount, 0);
  });
});
for (const tipo of /** @type {const} */ (['clientes', 'productos'])) {
  test(`cuota de ${tipo} rechaza el lote completo y permite aplicarlo tras ampliar el cupo`, async () => {
    const usuario = await iniciar();
    await ajuste(usuario, tipo, 1, 'limite');
    const opciones =
      tipo === 'clientes'
        ? {
            contenido: Buffer.from(
              'Nombre,Correo\nCliente A,a@ejemplo.invalid\nCliente B,b@ejemplo.invalid\n',
            ),
          }
        : {
            tipo: 'productos',
            contenido: Buffer.from('Nombre,Precio\nProducto A,1.25\nProducto B,2.50\n'),
            mapeo: '{"Nombre":"nombre","Precio":"precio_venta"}',
          };
    const fila = await cargaValidada(usuario, opciones);
    const problema = await error(await aplicar(usuario, fila), 403, 'LIMITE_DEL_PLAN');
    assert.equal(problema.limite, tipo);
    assert.equal(problema.usado, 0);
    assert.equal(problema.maximo, 1);
    assert.equal((await conteos(usuario))[tipo], 0);
    assert.equal((await estadoImportacion(usuario, fila.id)).estado, 'validada');
    await ajuste(usuario, tipo, 2, 'limite');
    assert.equal((await aplicar(usuario, fila)).status, 200);
    assert.equal((await conteos(usuario))[tipo], 2);
  });
}
test('dos importaciones compiten por el último cliente sin sobrepasar el plan', async () => {
  const usuario = await iniciar();
  await ajuste(usuario, 'clientes', 1, 'limite');
  const a = await cargaValidada(usuario);
  const b = await cargaValidada(usuario);
  const respuestas = await Promise.all([aplicar(usuario, a), aplicar(usuario, b)]);
  assert.deepEqual(respuestas.map((r) => r.status).sort(), [200, 403]);
  assert.equal((await conteos(usuario)).clientes, 1);
});
test('estado, versión y cuerpo estricto se comprueban antes de aplicar', async () => {
  const usuario = await iniciar();
  const fila = await cargaCreada(usuario);
  await error(await aplicar(usuario, fila), 409, 'ESTADO_INVALIDO');
  await validar(fila);
  await error(await aplicar(usuario, fila), 409, 'VERSION_CONFLICT');
  await error(await aplicar(usuario, fila, { version: 3 }), 409, 'VERSION_CONFLICT');
  await error(
    await aplicar(usuario, fila, { version: 2, empresa_id: usuario.cuenta.id }),
    400,
    'VALIDACION',
  );
  await error(await aplicar(usuario, fila, {}), 400, 'VALIDACION');
  assert.equal((await conteos(usuario)).clientes, 0);
});
test('aplicar no permite empresas ajenas, referencias retiradas o ausencia de sesión', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const fila = await cargaValidada(a);
  await error(await aplicar(b, fila), 404, 'NO_ENCONTRADO');
  await error(
    await peticion(`importaciones/${fila.id}/aplicar`, '', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: 2 }),
    }),
    401,
    'NO_AUTENTICADO',
  );
  await sql(a.cuenta.id, () =>
    cliente.query('UPDATE importacion SET eliminado_en=now() WHERE id=$1', [fila.id]),
  );
  await error(await aplicar(a, fila), 404, 'NO_ENCONTRADO');
  assert.equal((await conteos(a)).clientes, 0);
});
for (const rol of /** @type {const} */ (['vendedor', 'caja_almacen', 'contador'])) {
  test(`${rol} no puede aplicar importaciones`, async () => {
    const usuario = await iniciar(rol);
    await error(await aplicar(usuario, { id: crearId(), version: 2 }), 403, 'SIN_PERMISO');
  });
}
test('aplicar exige derechos actuales, incluso al repetir una importación aplicada', async () => {
  const usuario = await iniciar('dueno', 'crece');
  const fila = await cargaValidada(usuario, {
    contenido: Buffer.from('Nombre,RFC\nCliente sintético,\n'),
    mapeo: '{"Nombre":"nombre","RFC":"rfc"}',
  });
  await ajuste(usuario, 'datos_cfdi', 0);
  await error(await aplicar(usuario, fila), 403, 'CAPACIDAD_NO_DISPONIBLE');
  await ajuste(usuario, 'datos_cfdi', 1);
  assert.equal((await aplicar(usuario, fila)).status, 200);
  await ajuste(usuario, 'importar_excel', 0);
  await error(await aplicar(usuario, fila), 403, 'CAPACIDAD_NO_DISPONIBLE');
  assert.equal((await conteos(usuario)).clientes, 1);
});
test('referencias retiradas tras validar se reportan sin crear productos inválidos', async () => {
  const usuario = await iniciar();
  const cat = await sql(usuario.cuenta.id, () =>
    cliente.query(
      "INSERT INTO categoria_producto(empresa_id,nombre) VALUES($1,'Categoría sintética') RETURNING id",
      [usuario.cuenta.id],
    ),
  );
  const fila = await cargaValidada(usuario, {
    tipo: 'productos',
    contenido: Buffer.from(
      `Nombre,Precio,Categoría\nProducto A,1.25,${cat.rows[0].id}\nProducto B,2.50,\n`,
    ),
    mapeo: '{"Nombre":"nombre","Precio":"precio_venta","Categoría":"categoria_id"}',
  });
  assert.equal((await estadoImportacion(usuario, fila.id)).filas_ok, 2);
  await sql(usuario.cuenta.id, () =>
    cliente.query('UPDATE categoria_producto SET eliminado_en=now() WHERE id=$1', [cat.rows[0].id]),
  );
  const r = await aplicar(usuario, fila);
  assert.equal(r.status, 200);
  const aplicada = importacionSchema.parse(await r.json());
  assert.equal(aplicada.filas_ok, 1);
  assert.equal(aplicada.filas_error, 1);
  assert.equal((await conteos(usuario)).productos, 1);
  const reporte = await peticion(`importaciones/${fila.id}/reporte`, usuario.tokens.access_token);
  assert.equal(
    importacionReporteRespuestaSchema.parse(await reporte.json()).errores[0]?.campo,
    'categoria_id',
  );
});
test('un archivo con todas las filas inválidas cierra con cero altas y sin consumir cupo', async () => {
  const usuario = await iniciar();
  await ajuste(usuario, 'clientes', 0, 'limite');
  const fila = await cargaValidada(usuario, {
    contenido: Buffer.from('Nombre,Correo\n,correo-privado-invalido\n'),
  });
  const r = await aplicar(usuario, fila);
  assert.equal(r.status, 200);
  const aplicada = importacionSchema.parse(await r.json());
  assert.equal(aplicada.estado, 'aplicada');
  assert.equal(aplicada.filas_ok, 0);
  assert.equal(aplicada.filas_error, 1);
  assert.equal((await conteos(usuario)).clientes, 0);
});
test('un fallo posterior a varios lotes revierte todas las altas y permite reintentar', async () => {
  const usuario = await iniciar();
  const contenido = Buffer.from(
    [
      'Nombre,Correo',
      ...Array.from({ length: 401 }, (_, i) => `Cliente ${i},cliente-${i}@ejemplo.invalid`),
    ].join('\n'),
  );
  const fila = await cargaValidada(usuario, { contenido });
  const bitacora = app.get(BitacoraService);
  const original = bitacora.registrar;
  bitacora.registrar = () => {
    throw new Error('Fallo sintético privado después de los lotes.');
  };
  try {
    await error(await aplicar(usuario, fila), 500, 'ERROR_INTERNO');
  } finally {
    bitacora.registrar = original;
  }
  assert.equal((await conteos(usuario)).clientes, 0);
  assert.equal((await estadoImportacion(usuario, fila.id)).estado, 'validada');
  const respuestas = await Promise.all([aplicar(usuario, fila), aplicar(usuario, fila)]);
  assert.deepEqual(
    respuestas.map((r) => r.status),
    [200, 200],
  );
  assert.equal((await conteos(usuario)).clientes, 401);
  assert.equal((await conteos(usuario)).eventos, 3);
});
test('una respuesta perdida después de COMMIT no duplica la aplicación al reintentar', async () => {
  const usuario = await iniciar();
  const fila = await cargaValidada(usuario);
  const conexion = app.get(PrismaService).cliente;
  const original = conexion.$transaction.bind(conexion);
  Object.defineProperty(conexion, '$transaction', {
    configurable: true,
    value: /** @param {unknown[]} argumentos */ async (...argumentos) => {
      await Reflect.apply(original, conexion, argumentos);
      throw new Error('Fallo sintético después de COMMIT.');
    },
  });
  try {
    await error(await aplicar(usuario, fila), 500, 'ERROR_INTERNO');
  } finally {
    Object.defineProperty(conexion, '$transaction', { configurable: true, value: original });
  }
  assert.equal((await conteos(usuario)).clientes, 1);
  assert.equal((await estadoImportacion(usuario, fila.id)).estado, 'aplicada');
  const repetida = await aplicar(usuario, fila);
  assert.equal(repetida.status, 200);
  assert.equal(importacionSchema.parse(await repetida.json()).version, 3);
  assert.equal((await conteos(usuario)).clientes, 1);
});

test('aplica el máximo de diez mil clientes en lotes dentro de la transacción acotada', async () => {
  const usuario = await iniciar('dueno', 'crece');
  const contenido = Buffer.from(
    [
      'Nombre,Correo',
      ...Array.from(
        { length: 10_000 },
        (_, i) => `Cliente sintético ${i},cliente-${i}@ejemplo.invalid`,
      ),
    ].join('\n'),
  );
  const fila = await cargaValidada(usuario, { contenido });
  const r = await aplicar(usuario, fila);
  assert.equal(r.status, 200);
  assert.equal(importacionSchema.parse(await r.json()).filas_ok, 10_000);
  assert.equal((await conteos(usuario)).clientes, 10_000);
});
test('un archivo alterado después de validar no se aplica ni consume cuota de clientes', async () => {
  const usuario = await iniciar();
  const fila = await cargaValidada(usuario);
  const archivo = await sql(usuario.cuenta.id, () =>
    cliente.query('SELECT ruta_storage FROM archivo WHERE id=$1', [fila.archivo_id]),
  );
  await fs.writeFile(
    path.join(directorio, archivo.rows[0].ruta_storage),
    'Archivo sintético alterado',
  );
  await error(await aplicar(usuario, fila), 400, 'VALIDACION');
  assert.equal((await conteos(usuario)).clientes, 0);
  assert.equal((await estadoImportacion(usuario, fila.id)).estado, 'validada');
});
test('una suscripción de solo lectura no permite aplicar aunque el archivo esté validado', async () => {
  const usuario = await iniciar();
  const fila = await cargaValidada(usuario);
  await sql(usuario.cuenta.id, () =>
    cliente.query(
      "UPDATE suscripcion SET estado='vencida',inicio_en=now()-interval '2 days',periodo_actual_fin=now()-interval '1 day',gracia_hasta=NULL WHERE empresa_id=$1",
      [usuario.cuenta.id],
    ),
  );
  await error(await aplicar(usuario, fila), 403, 'SIN_PERMISO');
  assert.equal((await conteos(usuario)).clientes, 0);
});
test('salida inválida después de aplicar revierte clientes, reporte y auditoría', async () => {
  const usuario = await iniciar();
  const fila = await cargaValidada(usuario);
  const servicio = app.get(ImportacionesService);
  const original = servicio.consultar.bind(servicio);
  servicio.consultar = async (id) =>
    /** @type {Awaited<ReturnType<typeof original>>} */ (
      /** @type {unknown} */ ({ ...(await original(id)), estado: 'no_valido' })
    );
  try {
    await error(await aplicar(usuario, fila), 500, 'ERROR_INTERNO');
  } finally {
    servicio.consultar = original;
  }
  assert.equal((await conteos(usuario)).clientes, 0);
  assert.equal((await conteos(usuario)).eventos, 2);
  assert.equal((await estadoImportacion(usuario, fila.id)).estado, 'validada');
});

test('POST guarda CSV privado, cuota exacta, autoría y auditoría atómicas; GET solo muestra metadatos', async () => {
  const usuario = await iniciar();
  const respuesta = await cargar(usuario);
  assert.equal(respuesta.status, 201);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  const fila = importacionSchema.parse(await respuesta.json());
  assert.equal(fila.empresa_id, usuario.cuenta.id);
  assert.equal(fila.creada_por, usuario.cuenta.membresia_id);
  assert.equal(fila.creado_por, usuario.cuenta.membresia_id);
  assert.equal(fila.actualizado_por, usuario.cuenta.membresia_id);
  assert.equal(fila.estado, 'cargada');
  assert.equal(fila.total_filas, 1);
  assert.equal(fila.filas_ok + fila.filas_error, 0);
  assert.equal(fila.version, 1);
  assert.equal(escrituras, 1);
  assert.deepEqual(await trabajos(usuario), [
    {
      id: fila.id,
      name: 'importaciones_validar',
      data: { empresa_id: usuario.cuenta.id, importacion_id: fila.id },
      state: 'created',
    },
  ]);
  assert.deepEqual(await conteos(usuario), {
    importaciones: 1,
    archivos: 1,
    clientes: 0,
    productos: 0,
    eventos: 1,
  });
  await app.get(TenantContext).ejecutar(identidad(usuario), async () => {
    const archivo = await app
      .get(TenantContext)
      .db.archivo.findFirstOrThrow({ where: { id: fila.archivo_id } });
    assert.equal(archivo.nombre_original, 'importacion.csv');
    assert.equal(archivo.mime, 'text/csv');
    assert.equal(archivo.categoria, 'importacion');
    assert.equal(archivo.tamano_bytes, BigInt(csv.length));
    assert.equal(archivo.sha256, createHash('sha256').update(csv).digest('hex'));
    assert.deepEqual(await storage.leer(usuario.cuenta.id, archivo.ruta_storage), csv);
    assert.equal(await app.get(ContadoresLimite).contar('archivos_mb'), BigInt(csv.length));
    const evento = await app
      .get(TenantContext)
      .db.bitacoraAuditoria.findFirstOrThrow({ where: { entidad_id: fila.id } });
    assert.equal(evento.accion, 'crear');
    assert.equal(evento.cambios, null);
    assert.equal(evento.usuario_id, usuario.cuenta.usuario_id);
  });
  const consulta = await peticion(`importaciones/${fila.id}`, usuario.tokens.access_token);
  assert.equal(consulta.status, 200);
  assert.equal(consulta.headers.get('cache-control'), 'no-store');
  const detalle = await consulta.json();
  assert.deepEqual(detalle, fila);
  for (const campo of ['ruta_storage', 'nombre_original', 'mime', 'sha256', 'archivo', 'filas'])
    assert.equal(Object.hasOwn(detalle, campo), false);
});

test('acepta xlsx de productos por su tipo real y conserva códigos textuales sin crear negocio', async () => {
  const usuario = await iniciar();
  const libro = new ExcelJS.Workbook();
  libro.addWorksheet('Productos').addRows([
    ['Nombre', 'Precio', 'Código'],
    ['Producto sintético', '12.50', '00123'],
  ]);
  const contenido = Buffer.from(await libro.xlsx.writeBuffer());
  const r = await cargar(usuario, {
    tipo: 'productos',
    mapeo: '{"Nombre":"nombre","Precio":"precio_venta","Código":"codigo_barras"}',
    contenido,
  });
  assert.equal(r.status, 201);
  const fila = importacionSchema.parse(await r.json());
  await sql(usuario.cuenta.id, async () => {
    const { rows } = await cliente.query('SELECT nombre_original,mime FROM archivo WHERE id=$1', [
      fila.archivo_id,
    ]);
    assert.equal(rows[0].nombre_original, 'importacion.xlsx');
    assert.equal(rows[0].mime, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  });
  assert.deepEqual(await conteos(usuario), {
    importaciones: 1,
    archivos: 1,
    clientes: 0,
    productos: 0,
    eventos: 1,
  });
});

test('dos empresas no consultan importaciones ajenas, retiradas ni inexistentes', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const r = await cargar(a);
  assert.equal(r.status, 201);
  const fila = importacionSchema.parse(await r.json());
  await error(
    await peticion(`importaciones/${fila.id}`, b.tokens.access_token),
    404,
    'NO_ENCONTRADO',
  );
  await error(
    await peticion(`importaciones/${crearId()}`, a.tokens.access_token),
    404,
    'NO_ENCONTRADO',
  );
  await sql(a.cuenta.id, () =>
    cliente.query('UPDATE importacion SET eliminado_en=now() WHERE id=$1', [fila.id]),
  );
  await error(
    await peticion(`importaciones/${fila.id}`, a.tokens.access_token),
    404,
    'NO_ENCONTRADO',
  );
  assert.equal(escrituras, 1);
});

test('empresa, actores y catálogos falsificados no se aceptan ni seleccionan contexto', async () => {
  const a = await iniciar();
  const b = await iniciar();
  for (const campo of ['empresa_id', 'creada_por', 'archivo_id', 'unidades', 'impuestos'])
    await error(await cargar(a, { extras: [[campo, b.cuenta.id]] }), 400, 'VALIDACION');
  await error(
    await cargar(a, { mapeo: '{"Nombre":"nombre","Correo":"empresa_id"}' }),
    400,
    'VALIDACION',
  );
  assert.equal(escrituras, 0);
  assert.deepEqual(await conteos(a), {
    importaciones: 0,
    archivos: 0,
    clientes: 0,
    productos: 0,
    eventos: 0,
  });
  assert.deepEqual(await conteos(b), {
    importaciones: 0,
    archivos: 0,
    clientes: 0,
    productos: 0,
    eventos: 0,
  });
  const respuesta = await cargar(a, {
    headers: { 'X-Empresa-Id': b.cuenta.id, 'X-Usuario-Id': b.cuenta.usuario_id },
  });
  assert.equal(respuesta.status, 201);
  const propia = importacionSchema.parse(await respuesta.json());
  assert.equal(propia.empresa_id, a.cuenta.id);
  assert.equal(propia.creada_por, a.cuenta.membresia_id);
});

for (const rol of /** @type {const} */ (['vendedor', 'caja_almacen', 'contador'])) {
  test(`${rol} no puede cargar ni consultar importaciones`, async () => {
    const usuario = await iniciar(rol);
    await error(await cargar(usuario), 403, 'SIN_PERMISO');
    await error(
      await peticion(`importaciones/${crearId()}`, usuario.tokens.access_token),
      403,
      'SIN_PERMISO',
    );
    assert.equal(escrituras, 0);
  });
}
test('sin sesión se rechazan carga y consulta antes de leer multipart', async () => {
  await error(await peticion('importaciones', '', { method: 'POST' }), 401, 'NO_AUTENTICADO');
  await error(await peticion(`importaciones/${crearId()}`, ''), 401, 'NO_AUTENTICADO');
  assert.equal(escrituras, 0);
});
test('Gratis y el ajuste que retira importar_excel bloquean ambas rutas', async () => {
  const gratis = await iniciar('dueno', 'gratis');
  const inicio = await iniciar();
  await ajuste(inicio, 'importar_excel', 0);
  for (const usuario of [gratis, inicio]) {
    await error(await cargar(usuario), 403, 'CAPACIDAD_NO_DISPONIBLE');
    await error(
      await peticion(`importaciones/${crearId()}`, usuario.tokens.access_token),
      403,
      'CAPACIDAD_NO_DISPONIBLE',
    );
  }
  assert.equal(escrituras, 0);
});
test('los campos fiscales requieren datos_cfdi; Crece permite cargarlos sin validarlos por fila', async () => {
  const inicio = await iniciar();
  const crece = await iniciar('dueno', 'crece');
  const opciones = {
    contenido: Buffer.from('Nombre,RFC\nCliente sintético,\n'),
    mapeo: '{"Nombre":"nombre","RFC":"rfc"}',
  };
  await error(await cargar(inicio, opciones), 403, 'CAPACIDAD_NO_DISPONIBLE');
  const r = await cargar(crece, opciones);
  assert.equal(r.status, 201);
  assert.equal(importacionSchema.parse(await r.json()).estado, 'cargada');
  assert.equal(escrituras, 1);
});
test('retirar el módulo CRM impide cargar clientes aunque importar_excel siga vigente', async () => {
  const usuario = await iniciar();
  await ajuste(usuario, 'crm', 0);
  await error(await cargar(usuario), 403, 'CAPACIDAD_NO_DISPONIBLE');
  assert.equal(escrituras, 0);
});
test('suscripción vencida permite leer metadatos y rechaza nuevas cargas', async () => {
  const usuario = await iniciar();
  const r = await cargar(usuario);
  assert.equal(r.status, 201);
  const fila = importacionSchema.parse(await r.json());
  await sql(usuario.cuenta.id, () =>
    cliente.query(
      "UPDATE suscripcion SET estado='vencida',inicio_en=now()-interval '2 days',periodo_actual_fin=now()-interval '1 day',gracia_hasta=NULL WHERE empresa_id=$1",
      [usuario.cuenta.id],
    ),
  );
  await error(await cargar(usuario), 403, 'SIN_PERMISO');
  const consulta = await peticion(`importaciones/${fila.id}`, usuario.tokens.access_token);
  assert.equal(consulta.status, 200);
  assert.equal(escrituras, 1);
});

/** @type {[string,OpcionesCarga,number][]} */
const rechazos = [
  ['archivo ausente', { sinArchivo: true }, 400],
  ['archivo vacío', { contenido: Buffer.alloc(0) }, 400],
  ['PDF con nombre engañoso', { contenido: Buffer.from('%PDF-1.7\nContenido sintético') }, 415],
  ['UTF-8 inválido', { contenido: Buffer.from([0xff, 0xfe, 0x41]) }, 400],
  ['tamaño mayor de 5 MiB', { contenido: Buffer.alloc(MAXIMO_ARCHIVO_IMPORTACION + 1, 97) }, 413],
  ['JSON de mapeo incompleto', { mapeo: '{' }, 400],
  ['mapeo mayor de 32 KiB', { mapeo: 'a'.repeat(32_769) }, 400],
  ['cabecera que no existe', { mapeo: '{"Ausente":"nombre"}' }, 400],
  ['destino duplicado', { mapeo: '{"Nombre":"nombre","Correo":"nombre"}' }, 400],
  ['tipo repetido', { extras: [['tipo', 'productos']] }, 400],
  ['dos archivos', { otroArchivo: true }, 400],
  ['archivo con nombre de campo inesperado', { campoArchivo: 'otro' }, 400],
];
for (const [caso, opciones, estado] of rechazos) {
  test(`rechaza ${caso} sin persistir archivos, negocio ni auditoría`, async () => {
    const usuario = await iniciar();
    await error(await cargar(usuario, opciones), estado, 'VALIDACION');
    assert.equal(escrituras, 0);
    assert.deepEqual(await conteos(usuario), {
      importaciones: 0,
      archivos: 0,
      clientes: 0,
      productos: 0,
      eventos: 0,
    });
  });
}
test('rechaza JSON en la ruta multipart y parámetros inválidos', async () => {
  const usuario = await iniciar();
  await error(
    await peticion('importaciones', usuario.tokens.access_token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }),
    415,
    'VALIDACION',
  );
  await error(
    await peticion('importaciones/no-es-un-uuid', usuario.tokens.access_token),
    400,
    'VALIDACION',
  );
  assert.equal(escrituras, 0);
});

test('acepta exactamente 5 MiB estructurales sin declarar filas validadas', async () => {
  const usuario = await iniciar();
  const cabecera = Buffer.from('Nombre\n');
  const fila = Buffer.from(`${'a'.repeat(9998)}\n`);
  const cantidad = Math.floor((MAXIMO_ARCHIVO_IMPORTACION - cabecera.length) / fila.length);
  const resto = MAXIMO_ARCHIVO_IMPORTACION - cabecera.length - fila.length * cantidad;
  const contenido = Buffer.concat([
    cabecera,
    ...Array.from({ length: cantidad }, () => fila),
    Buffer.from(`${'b'.repeat(resto - 1)}\n`),
  ]);
  assert.equal(contenido.length, MAXIMO_ARCHIVO_IMPORTACION);
  const r = await cargar(usuario, { contenido, mapeo: '{"Nombre":"nombre"}' });
  assert.equal(r.status, 201);
  const resultado = importacionSchema.parse(await r.json());
  assert.equal(resultado.total_filas, cantidad + 1);
  assert.equal(resultado.filas_ok, 0);
});
test('cuota agotada rechaza antes del disco y dos cargas compiten por el último cupo', async () => {
  const usuario = await iniciar();
  await ajuste(usuario, 'archivos_mb', 1, 'limite');
  const contenido = Buffer.from(`Nombre\n${'a'.repeat(9998)}\n`);
  const filas = Buffer.from('Nombre\n' + `${'b'.repeat(9998)}\n`.repeat(61));
  assert.ok(filas.length > 600_000);
  const opciones = { contenido: filas, mapeo: '{"Nombre":"nombre"}' };
  const respuestas = await Promise.all([cargar(usuario, opciones), cargar(usuario, opciones)]);
  assert.deepEqual(respuestas.map((r) => r.status).sort(), [201, 403]);
  const rechazo = respuestas.find((r) => r.status === 403);
  assert.ok(rechazo);
  const problema = await error(rechazo, 403, 'LIMITE_DEL_PLAN');
  assert.equal(problema.limite, 'archivos_mb');
  assert.equal(problema.maximo, 1);
  assert.equal(escrituras, 1);
  await ajuste(usuario, 'archivos_mb', 0, 'limite');
  await error(
    await cargar(usuario, { contenido, mapeo: '{"Nombre":"nombre"}' }),
    403,
    'LIMITE_DEL_PLAN',
  );
  assert.equal(escrituras, 1);
  assert.deepEqual(await conteos(usuario), {
    importaciones: 1,
    archivos: 1,
    clientes: 0,
    productos: 0,
    eventos: 1,
  });
});
test('fallo de disco revierte toda la operación sin devolver datos internos', async () => {
  const usuario = await iniciar();
  fallarDisco = true;
  await error(await cargar(usuario), 500, 'ERROR_INTERNO');
  assert.deepEqual(await conteos(usuario), {
    importaciones: 0,
    archivos: 0,
    clientes: 0,
    productos: 0,
    eventos: 0,
  });
});

for (const cambio of ['capacidad', 'membresia']) {
  test(`revalida ${cambio} si cambió mientras la carga esperaba el bloqueo de cupos`, async () => {
    const usuario = await iniciar();
    await cliente.query('BEGIN');
    let confirmada = false;
    /** @type {Promise<Response>|undefined} */
    let solicitud;
    try {
      await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [usuario.cuenta.id]);
      await cliente.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text,0))', [
        `nucleo:cupos:${usuario.cuenta.id}`,
      ]);
      let terminada = false;
      solicitud = cargar(usuario).then((r) => {
        terminada = true;
        return r;
      });
      let esperando = false;
      for (let intento = 0; intento < 200; intento++) {
        assert.equal(terminada, false, 'La carga terminó antes de liberar el bloqueo.');
        const { rows } = await cliente.query(
          "SELECT EXISTS(SELECT 1 FROM pg_locks l JOIN pg_stat_activity a USING(pid) WHERE NOT l.granted AND l.locktype='advisory' AND a.usename=current_user AND a.datname=current_database() AND l.pid<>pg_backend_pid()) esperando",
        );
        if (rows[0]?.esperando) {
          esperando = true;
          break;
        }
        await esperar(10);
      }
      assert.ok(esperando, 'La carga no llegó al bloqueo de cupos.');
      if (cambio === 'capacidad')
        await cliente.query(
          "INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor,motivo) SELECT empresa_id,id,'capacidad','importar_excel',0,'Retirada sintética concurrente' FROM suscripcion WHERE empresa_id=$1",
          [usuario.cuenta.id],
        );
      else
        await cliente.query("UPDATE membresia SET estado='suspendida' WHERE id=$1", [
          usuario.cuenta.membresia_id,
        ]);
      await cliente.query('COMMIT');
      confirmada = true;
      await error(
        await solicitud,
        cambio === 'capacidad' ? 403 : 401,
        cambio === 'capacidad' ? 'CAPACIDAD_NO_DISPONIBLE' : 'NO_AUTENTICADO',
      );
      assert.equal(escrituras, 0);
      assert.deepEqual(await conteos(usuario), {
        importaciones: 0,
        archivos: 0,
        clientes: 0,
        productos: 0,
        eventos: 0,
      });
    } finally {
      if (!confirmada) await cliente.query('ROLLBACK');
      if (solicitud) await Promise.allSettled([solicitud]);
    }
  });
}
test('fallo de auditoría revierte archivo/importación y cuota; el objeto huérfano queda para mantenimiento', async () => {
  const usuario = await iniciar();
  const bitacora = app.get(BitacoraService);
  const original = bitacora.registrar;
  bitacora.registrar = () => {
    throw new Error('Fallo sintético privado de auditoría.');
  };
  try {
    await error(await cargar(usuario), 500, 'ERROR_INTERNO');
  } finally {
    bitacora.registrar = original;
  }
  assert.equal(escrituras, 1);
  assert.deepEqual(await conteos(usuario), {
    importaciones: 0,
    archivos: 0,
    clientes: 0,
    productos: 0,
    eventos: 0,
  });
  const objetos = await fs.readdir(path.join(directorio, usuario.cuenta.id));
  assert.equal(objetos.length, 1);
});
test('fallo posterior de respuesta revierte registros y bitácora de la misma transacción', async () => {
  const usuario = await iniciar();
  const servicio = app.get(ImportacionesService);
  const original = servicio.cargar.bind(servicio);
  servicio.cargar = async (...argumentos) =>
    /** @type {Awaited<ReturnType<typeof original>>} */ (
      /** @type {unknown} */ ({ ...(await original(...argumentos)), estado: 'no_valido' })
    );
  try {
    await error(await cargar(usuario), 500, 'ERROR_INTERNO');
  } finally {
    servicio.cargar = original;
  }
  assert.deepEqual(await conteos(usuario), {
    importaciones: 0,
    archivos: 0,
    clientes: 0,
    productos: 0,
    eventos: 0,
  });
  assert.deepEqual(await trabajos(usuario), []);
});

test('fallo después de publicar revierte también el trabajo y no deja una importación sin procesar', async () => {
  const usuario = await iniciar();
  const cola = app.get(ColaJobsService);
  const publicar = cola.publicarValidacion.bind(cola);
  cola.publicarValidacion = async (id) => {
    await publicar(id);
    throw new Error('Fallo sintético después de encolar.');
  };
  try {
    await error(await cargar(usuario), 500, 'ERROR_INTERNO');
  } finally {
    cola.publicarValidacion = publicar;
  }
  assert.deepEqual(await trabajos(usuario), []);
  assert.deepEqual(await conteos(usuario), {
    importaciones: 0,
    archivos: 0,
    clientes: 0,
    productos: 0,
    eventos: 0,
  });
});

test('la cola usa esquema técnico del migrador y la API no tiene permisos de DDL o administración', async () => {
  const { rows } = await cliente.query(
    "SELECT pg_get_userbyid(nspowner) propietario,has_schema_privilege(current_user,'nucleo_jobs','CREATE') crea,has_function_privilege(current_user,'nucleo_jobs.create_queue(text,jsonb)','EXECUTE') administra FROM pg_namespace WHERE nspname='nucleo_jobs'",
  );
  assert.deepEqual(rows, [{ propietario: 'nucleo_migrator', crea: false, administra: false }]);
  await cliente.query('BEGIN');
  try {
    await assert.rejects(cliente.query('CREATE TABLE nucleo_jobs.no_permitida(id integer)'), {
      code: '42501',
    });
  } finally {
    await cliente.query('ROLLBACK');
  }
});

test('worker no acepta actor del payload ni importa una referencia de otra empresa', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const fila = await cargaCreada(a);
  await app
    .get(ValidarImportacionService)
    .procesar({ empresa_id: b.cuenta.id, importacion_id: fila.id });
  await app
    .get(ValidarImportacionService)
    .procesar({ empresa_id: a.cuenta.id, importacion_id: fila.id, rol: 'dueno' });
  assert.equal((await estadoImportacion(a, fila.id)).estado, 'cargada');
  assert.equal((await conteos(b)).importaciones, 0);
});
for (const retirada of ['capacidad', 'membresia', 'rol']) {
  test(`worker revalida ${retirada} antes de validar y conserva un error sin datos personales`, async () => {
    const usuario = await iniciar();
    const fila = await cargaCreada(usuario);
    if (retirada === 'capacidad') await ajuste(usuario, 'importar_excel', 0);
    else
      await sql(usuario.cuenta.id, () =>
        cliente.query(
          retirada === 'membresia'
            ? "UPDATE membresia SET estado='suspendida' WHERE id=$1"
            : "UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave='vendedor') WHERE id=$1",
          [usuario.cuenta.membresia_id],
        ),
      );
    await validar(fila);
    assert.equal((await estadoImportacion(usuario, fila.id)).estado, 'fallida');
    const errores = await sql(usuario.cuenta.id, () =>
      cliente.query('SELECT fila,mensaje FROM importacion_error WHERE importacion_id=$1', [
        fila.id,
      ]),
    );
    assert.equal(errores.rowCount, 1);
    assert.equal(errores.rows[0].fila, 1);
    assert.equal(JSON.stringify(errores.rows).includes('@ejemplo.invalid'), false);
  });
}
test('integridad incorrecta marca fallida sin interpretar el contenido alterado', async () => {
  const usuario = await iniciar();
  const fila = await cargaCreada(usuario);
  const archivo = await sql(usuario.cuenta.id, () =>
    cliente.query('SELECT ruta_storage FROM archivo WHERE id=$1', [fila.archivo_id]),
  );
  await fs.writeFile(
    path.join(directorio, archivo.rows[0].ruta_storage),
    'Contenido privado sintético alterado',
  );
  await validar(fila);
  assert.equal((await estadoImportacion(usuario, fila.id)).estado, 'fallida');
});
test('fallo transitorio de lectura revierte y permite reintentar; el último intento deja fallo visible', async () => {
  const usuario = await iniciar();
  const fila = await cargaCreada(usuario);
  fallarLectura = true;
  await assert.rejects(validar(fila), {
    message: 'No se pudo completar la validación. Se reintentará el trabajo.',
  });
  assert.equal((await estadoImportacion(usuario, fila.id)).estado, 'cargada');
  fallarLectura = false;
  await validar(fila);
  assert.equal((await estadoImportacion(usuario, fila.id)).estado, 'validada');
  const otra = await cargaCreada(usuario);
  fallarLectura = true;
  await validar(otra, true);
  assert.equal((await estadoImportacion(usuario, otra.id)).estado, 'fallida');
});
test('fallo de auditoría del worker revierte reporte, conteos y estado juntos', async () => {
  const usuario = await iniciar();
  const fila = await cargaCreada(usuario, {
    contenido: Buffer.from('Nombre,Correo\n,correo-privado-invalido\n'),
  });
  const bitacora = app.get(BitacoraService);
  const original = bitacora.registrar;
  bitacora.registrar = () => {
    throw new Error('Fallo sintético privado de auditoría.');
  };
  try {
    await assert.rejects(validar(fila));
  } finally {
    bitacora.registrar = original;
  }
  assert.equal((await estadoImportacion(usuario, fila.id)).estado, 'cargada');
  const antes = await sql(usuario.cuenta.id, () =>
    cliente.query('SELECT id FROM importacion_error WHERE importacion_id=$1', [fila.id]),
  );
  assert.equal(antes.rowCount, 0);
  await validar(fila);
  assert.equal((await estadoImportacion(usuario, fila.id)).filas_error, 1);
});
test('referencias de categoría y responsable de otra empresa son errores por fila', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const fila = await cargaCreada(a, {
    contenido: Buffer.from(`Nombre,Responsable\nCliente sintético,${b.cuenta.membresia_id}\n`),
    mapeo: '{"Nombre":"nombre","Responsable":"responsable_id"}',
  });
  await validar(fila);
  assert.equal((await estadoImportacion(a, fila.id)).filas_error, 1);
  const categoria = await sql(b.cuenta.id, () =>
    cliente.query(
      "INSERT INTO categoria_producto(empresa_id,nombre) VALUES($1,'Categoría sintética') RETURNING id",
      [b.cuenta.id],
    ),
  );
  const producto = await cargaCreada(a, {
    tipo: 'productos',
    contenido: Buffer.from(
      `Nombre,Precio,Categoría\nProducto sintético,12.50,${categoria.rows[0].id}\n`,
    ),
    mapeo: '{"Nombre":"nombre","Precio":"precio_venta","Categoría":"categoria_id"}',
  });
  await validar(producto);
  assert.equal((await estadoImportacion(a, producto.id)).filas_error, 1);
});

test('reporte pagina errores por fila y cursor sin duplicar; la vista previa oculta filas inválidas', async () => {
  const usuario = await iniciar();
  const contenido = Buffer.from(
    'Nombre,Correo\n,correo-privado-invalido\nCliente válido,cliente@ejemplo.invalid\n,otro-privado-invalido\n',
  );
  const fila = await cargaCreada(usuario, { contenido });
  const pendiente = await peticion(`importaciones/${fila.id}/reporte`, usuario.tokens.access_token);
  assert.equal(pendiente.status, 200);
  assert.equal(
    importacionReporteRespuestaSchema.parse(await pendiente.json()).trabajo,
    'pendiente',
  );
  await error(
    await peticion(`importaciones/${fila.id}/vista-previa`, usuario.tokens.access_token),
    409,
    'ESTADO_INVALIDO',
  );
  await validar(fila);
  let cursor = null;
  const errores = [];
  do {
    const r = await peticion(
      `importaciones/${fila.id}/reporte?limit=1${cursor ? `&cursor=${cursor}` : ''}`,
      usuario.tokens.access_token,
    );
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    const pagina = importacionReporteRespuestaSchema.parse(await r.json());
    assert.equal(pagina.trabajo, 'terminado');
    assert.equal(pagina.importacion.filas_error, 2);
    errores.push(...pagina.errores);
    cursor = pagina.siguiente_cursor;
  } while (cursor);
  assert.equal(errores.length, 4);
  assert.equal(new Set(errores.map((e) => e.id)).size, 4);
  assert.deepEqual(
    errores.map((e) => e.fila),
    [2, 2, 4, 4],
  );
  assert.equal(JSON.stringify(errores).includes('privado-invalido'), false);
  const r = await peticion(`importaciones/${fila.id}/vista-previa`, usuario.tokens.access_token);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const vista = importacionVistaPreviaSchema.parse(await r.json());
  assert.equal(vista.muestra.length, 3);
  assert.equal(vista.muestra[0]?.valores, null);
  assert.deepEqual(vista.muestra[1]?.valores, {
    nombre: 'Cliente válido',
    correo: 'cliente@ejemplo.invalid',
  });
  assert.equal(vista.muestra[2]?.valores, null);
  assert.equal(JSON.stringify(vista).includes('privado-invalido'), false);
  assert.equal((await conteos(usuario)).eventos, 3);
});
test('las consultas de reporte y vista previa aíslan empresas e importaciones retiradas', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const fila = await cargaCreada(a);
  await validar(fila);
  for (const ruta of ['reporte', 'vista-previa'])
    await error(
      await peticion(`importaciones/${fila.id}/${ruta}`, b.tokens.access_token),
      404,
      'NO_ENCONTRADO',
    );
  await sql(a.cuenta.id, () =>
    cliente.query('UPDATE importacion SET eliminado_en=now() WHERE id=$1', [fila.id]),
  );
  for (const ruta of ['reporte', 'vista-previa'])
    await error(
      await peticion(`importaciones/${fila.id}/${ruta}`, a.tokens.access_token),
      404,
      'NO_ENCONTRADO',
    );
});
for (const rol of /** @type {const} */ (['vendedor', 'caja_almacen', 'contador'])) {
  test(`${rol} no puede consultar reportes ni vista previa`, async () => {
    const usuario = await iniciar(rol);
    for (const ruta of ['reporte', 'vista-previa'])
      await error(
        await peticion(`importaciones/${crearId()}/${ruta}`, usuario.tokens.access_token),
        403,
        'SIN_PERMISO',
      );
  });
}
test('se rechazan cursores de otra importación, límites y campos de empresa falsificados', async () => {
  const usuario = await iniciar();
  const opciones = { contenido: Buffer.from('Nombre,Correo\n,correo-invalido\n') };
  const a = await cargaCreada(usuario, opciones);
  const b = await cargaCreada(usuario, opciones);
  await validar(a);
  await validar(b);
  const r = await peticion(`importaciones/${b.id}/reporte`, usuario.tokens.access_token);
  const cursor = importacionReporteRespuestaSchema.parse(await r.json()).errores[0]?.id;
  assert.ok(cursor);
  for (const consulta of [
    `cursor=${cursor}`,
    'limit=51',
    'empresa_id=' + usuario.cuenta.id,
    'cursor=invalido',
  ])
    await error(
      await peticion(`importaciones/${a.id}/reporte?${consulta}`, usuario.tokens.access_token),
      400,
      'VALIDACION',
    );
});
test('retirar importar_excel o datos_cfdi impide descargar valores de la vista previa', async () => {
  const usuario = await iniciar('dueno', 'crece');
  const fila = await cargaCreada(usuario, {
    contenido: Buffer.from('Nombre,RFC\nCliente sintético,\n'),
    mapeo: '{"Nombre":"nombre","RFC":"rfc"}',
  });
  await validar(fila);
  await ajuste(usuario, 'datos_cfdi', 0);
  await error(
    await peticion(`importaciones/${fila.id}/vista-previa`, usuario.tokens.access_token),
    403,
    'CAPACIDAD_NO_DISPONIBLE',
  );
  await ajuste(usuario, 'importar_excel', 0);
  await error(
    await peticion(`importaciones/${fila.id}/reporte`, usuario.tokens.access_token),
    403,
    'CAPACIDAD_NO_DISPONIBLE',
  );
});
test('modo de solo lectura permite consultar reporte y muestra ya validados', async () => {
  const usuario = await iniciar();
  const fila = await cargaCreada(usuario);
  await validar(fila);
  await sql(usuario.cuenta.id, () =>
    cliente.query(
      "UPDATE suscripcion SET estado='vencida',inicio_en=now()-interval '2 days',periodo_actual_fin=now()-interval '1 day',gracia_hasta=NULL WHERE empresa_id=$1",
      [usuario.cuenta.id],
    ),
  );
  for (const ruta of ['reporte', 'vista-previa'])
    assert.equal(
      (await peticion(`importaciones/${fila.id}/${ruta}`, usuario.tokens.access_token)).status,
      200,
    );
});
test('la muestra recorta texto, limita bytes UTF-8 y nunca entrega rutas privadas', async () => {
  const usuario = await iniciar();
  const contenido = Buffer.from(
    [
      'Nombre,Precio,Descripción',
      ...Array.from({ length: 25 }, () => `${'ñ'.repeat(200)},12.50,${'á'.repeat(8000)}`),
    ].join('\n'),
  );
  const fila = await cargaCreada(usuario, {
    tipo: 'productos',
    contenido,
    mapeo: '{"Nombre":"nombre","Precio":"precio_venta","Descripción":"descripcion"}',
  });
  await validar(fila);
  const r = await peticion(`importaciones/${fila.id}/vista-previa`, usuario.tokens.access_token);
  assert.equal(r.status, 200);
  const texto = await r.text();
  assert.ok(Buffer.byteLength(texto) < 17_000);
  const vista = importacionVistaPreviaSchema.parse(JSON.parse(texto));
  assert.equal(vista.muestra_recortada, true);
  assert.ok(vista.muestra.length > 0 && vista.muestra.length < 20);
  assert.equal(vista.muestra[0]?.valores?.['descripcion']?.length, 200);
  assert.ok(vista.muestra[0]?.campos_recortados.includes('descripcion'));
  for (const campo of ['ruta_storage', 'sha256', 'nombre_original'])
    assert.equal(texto.includes(campo), false);
});
test('reporte comunica un fallo del trabajo y la muestra comprueba de nuevo la integridad', async () => {
  const usuario = await iniciar();
  const fila = await cargaCreada(usuario);
  await cliente.query("UPDATE nucleo_jobs.job SET state='failed',completed_on=now() WHERE id=$1", [
    fila.id,
  ]);
  const r = await peticion(`importaciones/${fila.id}/reporte`, usuario.tokens.access_token);
  assert.equal(r.status, 200);
  assert.equal(importacionReporteRespuestaSchema.parse(await r.json()).trabajo, 'fallido');
  await validar(fila);
  const archivo = await sql(usuario.cuenta.id, () =>
    cliente.query('SELECT ruta_storage FROM archivo WHERE id=$1', [fila.archivo_id]),
  );
  await fs.writeFile(
    path.join(directorio, archivo.rows[0].ruta_storage),
    'Contenido privado alterado',
  );
  await error(
    await peticion(`importaciones/${fila.id}/vista-previa`, usuario.tokens.access_token),
    400,
    'VALIDACION',
  );
});
