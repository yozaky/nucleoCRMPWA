import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { cargarEntornoLocal, RAIZ_REPOSITORIO, validarUrlLocal } from './db-local.mjs';

const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
const { Test } = requireApi('@nestjs/testing');
const { ConfigService } = requireApi('@nestjs/config');
/** @type {Awaited<ReturnType<typeof import('../apps/api/src/bootstrap.js').crearApi>> | undefined} */
let app;
/** @type {import('../apps/api/src/common/tenant-context.js').TenantContext} */
let tenant;
/** @type {import('../apps/api/src/inventario/inventario.service.js').InventarioService} */
let inventario;
/** @type {pg.Client | undefined} */
let cliente;
/** @type {pg.Client | undefined} */
let limpiador;
/** @type {(import('../apps/api/src/common/tenant-context.js').IdentidadSesion & {almacen_id:string})[]} */
const sesiones = [];
const modoAnterior = process.env['NODE_ENV'];
let secuencia = 0;

/** @param {string} ruta */
async function importar(ruta) {
  return import(pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist', ruta)).href);
}

before(async () => {
  process.env['NODE_ENV'] = 'test';
  const entorno = await cargarEntornoLocal();
  const url = validarUrlLocal(entorno.DATABASE_URL, 'nucleo_app', 'nucleo_dev');
  url.pathname = '/nucleo_test';
  const urlLimpieza = validarUrlLocal(
    entorno.DATABASE_MIGRATION_URL,
    'nucleo_migrator',
    'nucleo_dev',
  );
  urlLimpieza.pathname = '/nucleo_test';
  cliente = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 5000 });
  limpiador = new pg.Client({ connectionString: urlLimpieza.href, connectionTimeoutMillis: 5000 });
  await cliente.connect();
  await limpiador.connect();
  await cliente.query('BEGIN');
  try {
    for (let indice = 0; indice < 2; indice++) {
      const usuario = await cliente.query(`INSERT INTO usuario(correo,password_hash,nombre)
        VALUES(uuidv7()::text || '@ejemplo.invalid','hash-sintetico','Inventario sintético') RETURNING id::text`);
      const ids = await cliente.query('SELECT uuidv7()::text AS id');
      const empresa_id = ids.rows[0].id;
      await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [empresa_id]);
      await cliente.query(
        `INSERT INTO empresa(id,slug,nombre_comercial)
        VALUES($1,$2,'Inventario sintético')`,
        [empresa_id, `inventario-${empresa_id}`],
      );
      const miembro = await cliente.query(
        `INSERT INTO membresia(empresa_id,usuario_id,rol_id)
        SELECT $1,$2,id FROM rol WHERE empresa_id IS NULL AND clave='dueno' RETURNING id::text`,
        [empresa_id, usuario.rows[0].id],
      );
      const almacen = await cliente.query(
        `INSERT INTO almacen(empresa_id,nombre)
        VALUES($1,'Almacén sintético') RETURNING id::text`,
        [empresa_id],
      );
      sesiones.push({
        empresa_id,
        usuario_id: usuario.rows[0].id,
        membresia_id: miembro.rows[0].id,
        rol: 'dueno',
        almacen_id: almacen.rows[0].id,
      });
    }
    await cliente.query('COMMIT');
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  }
  const { AppModule } = /** @type {typeof import('../apps/api/src/app.module.js')} */ (
    await importar('app.module.js')
  );
  const { validarEntorno } = /** @type {typeof import('../apps/api/src/config/entorno.js')} */ (
    await importar('config/entorno.js')
  );
  const { TenantContext } =
    /** @type {typeof import('../apps/api/src/common/tenant-context.js')} */ (
      await importar('common/tenant-context.js')
    );
  const { InventarioService } =
    /** @type {typeof import('../apps/api/src/inventario/inventario.service.js')} */ (
      await importar('inventario/inventario.service.js')
    );
  const modulo = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ConfigService)
    .useValue(
      new ConfigService(
        validarEntorno({
          NODE_ENV: 'test',
          DATABASE_URL: url.href,
          LOG_LEVEL: 'silent',
          JWT_ACCESS_SECRET: 'cd'.repeat(32),
        }),
      ),
    )
    .compile();
  app = modulo.createNestApplication({ logger: false });
  assert.ok(app);
  await app.init();
  tenant = app.get(TenantContext);
  inventario = app.get(InventarioService);
});

after(async () => {
  try {
    await app?.close();
    if (limpiador) {
      await limpiador.query('BEGIN');
      for (const sesion of sesiones) {
        await limpiador.query("SELECT set_config('app.empresa_id',$1,true)", [sesion.empresa_id]);
        // Solo datos sintéticos registrados por esta prueba y tablas de una lista fija.
        for (const tabla of [
          'config_cobranza',
          'movimiento_inventario',
          'existencia',
          'producto',
          'almacen',
          'membresia',
          'empresa',
        ]) {
          await limpiador.query(
            `DELETE FROM ${tabla} WHERE ${tabla === 'empresa' ? 'id' : 'empresa_id'}=$1`,
            [sesion.empresa_id],
          );
        }
        await limpiador.query('DELETE FROM usuario WHERE id=$1', [sesion.usuario_id]);
      }
      await limpiador.query('COMMIT');
    }
  } finally {
    await cliente?.end();
    await limpiador?.end();
    if (modoAnterior === undefined) delete process.env['NODE_ENV'];
    else process.env['NODE_ENV'] = modoAnterior;
  }
});

/** @param {number} indice */
function sesion(indice = 0) {
  const encontrada = sesiones[indice];
  assert.ok(encontrada);
  // TenantContext exige una identidad estricta; el almacén no forma parte de la sesión.
  return {
    empresa_id: encontrada.empresa_id,
    usuario_id: encontrada.usuario_id,
    membresia_id: encontrada.membresia_id,
    rol: encontrada.rol,
  };
}

/** @param {number} indice */
async function producto(indice = 0) {
  return tenant.ejecutar(sesion(indice), async () => {
    const unidad = await tenant.db.unidadMedida.findFirstOrThrow({ where: { clave_sat: 'H87' } });
    const impuesto = await tenant.db.impuesto.findFirstOrThrow({
      where: { empresa_id: null, clave: 'iva_16' },
    });
    const fila = await tenant.db.producto.create({
      data: {
        empresa_id: sesion(indice).empresa_id,
        tipo: 'producto',
        nombre: 'Producto sintético',
        unidad_id: unidad.id,
        impuesto_id: impuesto.id,
        precio_venta: '19.99',
        precio_incluye_iva: true,
        controla_inventario: true,
        stock_minimo: '1',
      },
    });
    return fila.id;
  });
}

/** @param {string} producto_id @param {number} indice */
function entrada(producto_id, indice = 0) {
  const actual = sesiones[indice];
  assert.ok(actual);
  return {
    producto_id,
    almacen_id: actual.almacen_id,
    tipo: 'entrada',
    cantidad: '1',
    costo_unitario: '0.10',
    clave_idempotencia: `sintetico:${++secuencia}`,
    ocurrio_en: '2026-10-18T10:00:00-06:00',
  };
}

/** @param {unknown} datos @param {number} indice */
function registrar(datos, indice = 0) {
  return tenant.ejecutar(sesion(indice), () => inventario.registrarMovimiento(datos));
}

/** @param {string} producto_id @param {number} indice */
function estado(producto_id, indice = 0) {
  return tenant.ejecutar(sesion(indice), async () => {
    const movimientos = await tenant.db.movimientoInventario.count({ where: { producto_id } });
    const existencia = await tenant.db.existencia.findFirst({ where: { producto_id } });
    const suma = await tenant.db.movimientoInventario.aggregate({
      where: { producto_id },
      _sum: { cantidad: true },
    });
    return {
      movimientos,
      cantidad: existencia?.cantidad.toFixed(3) ?? null,
      version: existencia?.version ?? null,
      suma: suma._sum.cantidad?.toFixed(3) ?? null,
    };
  });
}

/** @param {unknown} error */
function esEstadoInvalido(error) {
  return (
    error instanceof Error &&
    'getStatus' in error &&
    'getResponse' in error &&
    /** @type {import('../apps/api/src/common/problem-details.filter.js').ProblemException} */ (
      error
    ).getStatus() === 409 &&
    /** @type {{code?:string}} */ (
      /** @type {import('../apps/api/src/common/problem-details.filter.js').ProblemException} */ (
        error
      ).getResponse()
    ).code === 'ESTADO_INVALIDO'
  );
}

test('registra milésimas exactas, actor de sesión y suma del libro igual a existencia', async () => {
  const id = await producto();
  const datos = entrada(id);
  const primero = await registrar({ ...datos, cantidad: '0.1' });
  await registrar({ ...entrada(id), cantidad: '0.2' });
  await registrar({ ...entrada(id), tipo: 'salida', cantidad: '-0.001' });
  assert.equal(primero.creado_por, sesion().membresia_id);
  assert.equal(primero.empresa_id, sesion().empresa_id);
  assert.equal(primero.costo_unitario, '0.10');
  assert.deepEqual(await estado(id), {
    movimientos: 3,
    cantidad: '0.299',
    version: 3,
    suma: '0.299',
  });
});

test('repetir una clave normaliza decimales y zona horaria y conserva el resultado original', async () => {
  const id = await producto();
  const datos = entrada(id);
  const primero = await registrar(datos);
  await registrar(entrada(id));
  const repetido = await registrar({
    ...datos,
    cantidad: '1.000',
    costo_unitario: '0.1',
    ocurrio_en: '2026-10-18T16:00:00.000Z',
  });
  assert.deepEqual(repetido, primero);
  assert.deepEqual(await estado(id), {
    movimientos: 2,
    cantidad: '2.000',
    version: 2,
    suma: '2.000',
  });
});

test('seis reintentos concurrentes crean un solo movimiento y una sola existencia', async () => {
  const id = await producto();
  const datos = entrada(id);
  const resultados = await Promise.all(Array.from({ length: 6 }, () => registrar(datos)));
  for (const resultado of resultados) assert.deepEqual(resultado, resultados[0]);
  assert.deepEqual(await estado(id), {
    movimientos: 1,
    cantidad: '1.000',
    version: 1,
    suma: '1.000',
  });
});

test('una clave existente no puede cambiar cantidad, producto, costo ni motivo', async () => {
  const id = await producto();
  const otro = await producto();
  const datos = entrada(id);
  await registrar(datos);
  for (const cambios of [
    { cantidad: '2' },
    { producto_id: otro },
    { costo_unitario: '0.11' },
    { motivo: 'Cambio' },
  ])
    await assert.rejects(registrar({ ...datos, ...cambios }), esEstadoInvalido);
  assert.equal((await estado(id)).cantidad, '1.000');
  assert.equal((await estado(otro)).movimientos, 0);
});

test('entradas concurrentes con claves distintas acumulan sin perder cantidades', async () => {
  const id = await producto();
  await Promise.all(
    Array.from({ length: 12 }, () => registrar({ ...entrada(id), cantidad: '0.001' })),
  );
  assert.deepEqual(await estado(id), {
    movimientos: 12,
    cantidad: '0.012',
    version: 12,
    suma: '0.012',
  });
});

test('dos retiros concurrentes compiten por stock y solo uno puede consumirlo sin negativos', async () => {
  const id = await producto();
  await tenant.ejecutar(sesion(), () =>
    tenant.db.empresa.update({
      where: { id: sesion().empresa_id },
      data: { permite_stock_negativo: false },
    }),
  );
  try {
    await registrar(entrada(id));
    const resultados = await Promise.allSettled(
      Array.from({ length: 2 }, () =>
        registrar({
          ...entrada(id),
          tipo: 'salida',
          cantidad: '-0.750',
        }),
      ),
    );
    assert.equal(resultados.filter((r) => r.status === 'fulfilled').length, 1);
    const rechazo = resultados.find((r) => r.status === 'rejected');
    assert.ok(rechazo?.status === 'rejected' && esEstadoInvalido(rechazo.reason));
    assert.deepEqual(await estado(id), {
      movimientos: 2,
      cantidad: '0.250',
      version: 2,
      suma: '0.250',
    });
  } finally {
    await tenant.ejecutar(sesion(), () =>
      tenant.db.empresa.update({
        where: { id: sesion().empresa_id },
        data: { permite_stock_negativo: true },
      }),
    );
  }
});

test('rechazar un retiro sin existencia no crea filas ni consume su clave', async () => {
  const id = await producto();
  const datos = { ...entrada(id), tipo: 'salida', cantidad: '-0.001' };
  await tenant.ejecutar(sesion(), () =>
    tenant.db.empresa.update({
      where: { id: sesion().empresa_id },
      data: { permite_stock_negativo: false },
    }),
  );
  try {
    await assert.rejects(registrar(datos), esEstadoInvalido);
    assert.deepEqual(await estado(id), {
      movimientos: 0,
      cantidad: null,
      version: null,
      suma: null,
    });
  } finally {
    await tenant.ejecutar(sesion(), () =>
      tenant.db.empresa.update({
        where: { id: sesion().empresa_id },
        data: { permite_stock_negativo: true },
      }),
    );
  }
  await registrar(datos);
  assert.equal((await estado(id)).movimientos, 1);
});

test('permite existencia negativa cuando la empresa lo configura', async () => {
  const id = await producto();
  await registrar({ ...entrada(id), tipo: 'salida', cantidad: '-0.001' });
  assert.deepEqual(await estado(id), {
    movimientos: 1,
    cantidad: '-0.001',
    version: 1,
    suma: '-0.001',
  });
});

test('una cantidad acumulada fuera de NUMERIC(14,3) se rechaza sin escribir', async () => {
  const id = await producto();
  await registrar({ ...entrada(id), cantidad: '99999999999.999' });
  await assert.rejects(registrar({ ...entrada(id), cantidad: '0.001' }), esEstadoInvalido);
  assert.deepEqual(await estado(id), {
    movimientos: 1,
    cantidad: '99999999999.999',
    version: 1,
    suma: '99999999999.999',
  });
});

test('la reversa compensa una sola vez, incluso después de desactivar producto y almacén', async () => {
  const id = await producto();
  const original = await registrar(entrada(id));
  await tenant.ejecutar(sesion(), () =>
    tenant.db.producto.update({
      where: {
        empresa_id_id: { empresa_id: sesion().empresa_id, id },
      },
      data: {
        eliminado_en: new Date(),
        activo: false,
        controla_inventario: false,
      },
    }),
  );
  const datos = { ...entrada(id), tipo: 'salida', cantidad: '-1', revierte_a: original.id };
  await tenant.ejecutar(sesion(), () =>
    tenant.db.almacen.update({ where: { id: datos.almacen_id }, data: { activo: false } }),
  );
  try {
    const reversa = await registrar(datos);
    assert.deepEqual(await registrar(datos), reversa);
    await assert.rejects(
      registrar({ ...datos, clave_idempotencia: 'reversa-distinta' }),
      esEstadoInvalido,
    );
    assert.deepEqual(await estado(id), {
      movimientos: 2,
      cantidad: '0.000',
      version: 2,
      suma: '0.000',
    });
  } finally {
    await tenant.ejecutar(sesion(), () =>
      tenant.db.almacen.update({ where: { id: datos.almacen_id }, data: { activo: true } }),
    );
  }
});

test('una reversa no cambia producto, almacén ni cantidad del original y no usa movimientos ajenos', async () => {
  const id = await producto();
  const otro = await producto();
  const ajeno = await producto(1);
  const original = await registrar(entrada(id));
  const deOtraEmpresa = await registrar(entrada(ajeno, 1), 1);
  const base = { ...entrada(id), tipo: 'salida', cantidad: '-1', revierte_a: original.id };
  for (const cambios of [
    { cantidad: '-0.5' },
    { producto_id: otro },
    { almacen_id: sesiones[1]?.almacen_id },
    { revierte_a: deOtraEmpresa.id },
  ])
    await assert.rejects(registrar({ ...base, ...cambios }), esEstadoInvalido);
  assert.equal((await estado(id)).movimientos, 1);
});

test('fallar después de registrar dos movimientos revierte libro, existencia y claves', async () => {
  const id = await producto();
  const datos = entrada(id);
  await assert.rejects(
    tenant.ejecutar(sesion(), async () => {
      await inventario.registrarMovimiento(datos);
      await inventario.registrarMovimiento(entrada(id));
      throw new Error('Fallo sintético posterior a escribir.');
    }),
    /Fallo sintético/,
  );
  assert.deepEqual(await estado(id), { movimientos: 0, cantidad: null, version: null, suma: null });
  await registrar(datos);
  assert.equal((await estado(id)).movimientos, 1);
});

test('producto o almacén ajenos devuelven el mismo no encontrado y no se mezcla inventario', async () => {
  const propio = await producto();
  const ajeno = await producto(1);
  for (const datos of [
    entrada(ajeno),
    { ...entrada(propio), almacen_id: sesiones[1]?.almacen_id },
  ]) {
    await assert.rejects(registrar(datos), (error) => {
      return (
        error instanceof Error &&
        'getStatus' in error &&
        /** @type {import('../apps/api/src/common/problem-details.filter.js').ProblemException} */ (
          error
        ).getStatus() === 404
      );
    });
  }
  assert.equal((await estado(propio)).movimientos, 0);
  assert.equal((await estado(ajeno, 1)).movimientos, 0);
});

test('el servicio exige producto activo que controle inventario y rechaza identidad en los datos', async () => {
  const id = await producto();
  await tenant.ejecutar(sesion(), () =>
    tenant.db.producto.update({
      where: {
        empresa_id_id: { empresa_id: sesion().empresa_id, id },
      },
      data: { controla_inventario: false },
    }),
  );
  await assert.rejects(registrar(entrada(id)), esEstadoInvalido);
  await assert.rejects(registrar({ ...entrada(id), empresa_id: sesion(1).empresa_id }), (error) => {
    return (
      error instanceof Error &&
      'getStatus' in error &&
      /** @type {import('../apps/api/src/common/problem-details.filter.js').ProblemException} */ (
        error
      ).getStatus() === 400
    );
  });
  assert.equal((await estado(id)).movimientos, 0);
});

test('la misma clave en dos empresas crea libros independientes', async () => {
  const primero = await producto();
  const segundo = await producto(1);
  const clave_idempotencia = 'clave-compartida-sintetica';
  const resultados = await Promise.all([
    registrar({ ...entrada(primero), clave_idempotencia }),
    registrar({ ...entrada(segundo, 1), clave_idempotencia }, 1),
  ]);
  assert.notEqual(resultados[0]?.id, resultados[1]?.id);
  assert.equal((await estado(primero)).cantidad, '1.000');
  assert.equal((await estado(segundo, 1)).cantidad, '1.000');
});

test('no se puede registrar inventario fuera de TenantContext', async () => {
  const id = await producto();
  await assert.rejects(inventario.registrarMovimiento(entrada(id)), (error) => {
    return (
      error instanceof Error &&
      'getStatus' in error &&
      /** @type {import('../apps/api/src/common/problem-details.filter.js').ProblemException} */ (
        error
      ).getStatus() === 401
    );
  });
  assert.equal((await estado(id)).movimientos, 0);
});

test('la huella privada se conserva en el libro, no se expone y no puede cambiar en un reintento', async () => {
  const id = await producto(),
    datos = entrada(id),
    huella = 'a'.repeat(64);
  const primero = await tenant.ejecutar(sesion(), () =>
    inventario.registrarMovimiento(datos, huella),
  );
  const repetido = await tenant.ejecutar(sesion(), () =>
    inventario.registrarMovimiento(datos, huella),
  );
  assert.deepEqual(primero, repetido);
  assert.equal('solicitud_hash' in primero, false);
  await assert.rejects(
    tenant.ejecutar(sesion(), () => inventario.registrarMovimiento(datos, 'b'.repeat(64))),
    esEstadoInvalido,
  );
  await assert.rejects(registrar(datos), esEstadoInvalido);
  const guardado = await tenant.ejecutar(sesion(), () =>
    tenant.db.movimientoInventario.findFirstOrThrow({ where: { id: primero.id } }),
  );
  assert.equal(guardado.solicitud_hash, huella);
  assert.equal((await estado(id)).movimientos, 1);
});
