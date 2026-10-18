import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import datos from '../apps/api/prisma/semilla.json' with { type: 'json' };
import registro from '../apps/api/src/auth/registro-defaults.json' with { type: 'json' };
import { cargarEntornoLocal, RAIZ_REPOSITORIO, validarUrlLocal } from './db-local.mjs';
import { sembrarCatalogos } from './db-seed.mjs';

/** @param {(cliente: pg.Client) => Promise<void>} accion */
async function comoMigrador(accion) {
  const entorno = await cargarEntornoLocal();
  const url = validarUrlLocal(entorno.DATABASE_MIGRATION_URL, 'nucleo_migrator', 'nucleo_dev');
  url.pathname = '/nucleo_test';
  const cliente = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 5000 });
  try {
    await cliente.connect();
    await cliente.query('BEGIN');
    await accion(cliente);
  } finally {
    await cliente.query('ROLLBACK').catch(() => {});
    await cliente.end();
  }
}

test('los avisos de registro están versionados y la siembra conserva su contenido', async () => {
  await comoMigrador(async (cliente) => {
    const consulta =
      'SELECT tipo,version,contenido FROM aviso_privacidad_version WHERE empresa_id IS NULL AND version=$1 ORDER BY tipo';
    const inicial = await cliente.query(consulta, [registro.documentos.version]);
    assert.deepEqual(inicial.rows, [
      {
        tipo: 'integral',
        version: registro.documentos.version,
        contenido: registro.documentos.aviso_integral,
      },
      {
        tipo: 'simplificado',
        version: registro.documentos.version,
        contenido: registro.documentos.aviso_simplificado,
      },
    ]);
    await sembrarCatalogos(cliente);
    assert.deepEqual(
      (await cliente.query(consulta, [registro.documentos.version])).rows,
      inicial.rows,
    );
    await cliente.query(
      "UPDATE aviso_privacidad_version SET contenido='BORRADOR: requiere revisión de un abogado. Texto conservado.' WHERE empresa_id IS NULL AND version=$1",
      [registro.documentos.version],
    );
    await sembrarCatalogos(cliente);
    const modificado = await cliente.query(consulta, [registro.documentos.version]);
    assert.ok(modificado.rows.every((r) => r.contenido.endsWith('Texto conservado.')));
  });
});

test('los cuatro planes tienen sus precios, límites y capacidades iniciales', async () => {
  await comoMigrador(async (cliente) => {
    const planes = await cliente.query(
      'SELECT clave,precio_mensual_mxn::text AS mensual,precio_anual_mxn::text AS anual FROM plan ORDER BY orden',
    );
    assert.deepEqual(
      planes.rows,
      datos.planes.map((p) => ({ clave: p.clave, mensual: p.mensual, anual: p.anual })),
    );
    for (const plan of datos.planes) {
      const limites = await cliente.query(
        `SELECT l.limite_clave,l.valor FROM plan_limite l JOIN plan p ON p.id=l.plan_id WHERE p.clave=$1`,
        [plan.clave],
      );
      assert.deepEqual(
        Object.fromEntries(limites.rows.map((l) => [l.limite_clave, l.valor])),
        plan.limites,
      );
      const capacidades = await cliente.query(
        `SELECT pc.capacidad_clave FROM plan_capacidad pc JOIN plan p ON p.id=pc.plan_id WHERE p.clave=$1 ORDER BY pc.capacidad_clave`,
        [plan.clave],
      );
      assert.deepEqual(
        capacidades.rows.map((c) => c.capacidad_clave),
        [...plan.capacidades].sort(),
      );
    }
  });
});

test('la siembra es idempotente y conserva precios y límites modificados después', async () => {
  await comoMigrador(async (cliente) => {
    const consulta = `SELECT
      (SELECT jsonb_agg(p ORDER BY clave) FROM plan p) AS planes,
      (SELECT count(*)::int FROM rol) AS roles,
      (SELECT count(*)::int FROM rol_permiso) AS permisos,
      (SELECT count(*)::int FROM plan_capacidad) AS capacidades,
      (SELECT count(*)::int FROM impuesto) AS impuestos,
      (SELECT count(*)::int FROM unidad_medida) AS unidades`;
    const antes = await cliente.query(consulta);
    await sembrarCatalogos(cliente);
    await sembrarCatalogos(cliente);
    assert.deepEqual((await cliente.query(consulta)).rows, antes.rows);
    await cliente.query("UPDATE plan SET precio_mensual_mxn=250 WHERE clave='inicio'");
    await cliente.query(
      "UPDATE plan_limite SET valor=400 WHERE plan_id=(SELECT id FROM plan WHERE clave='inicio') AND limite_clave='clientes'",
    );
    await sembrarCatalogos(cliente);
    const modificado = await cliente.query(`SELECT p.precio_mensual_mxn::text AS precio,l.valor
      FROM plan p JOIN plan_limite l ON l.plan_id=p.id WHERE p.clave='inicio' AND l.limite_clave='clientes'`);
    assert.deepEqual(modificado.rows, [{ precio: '250.00', valor: 400 }]);
  });
});

test('los roles conservan la matriz sembrada y Contador solo tiene consulta', async () => {
  await comoMigrador(async (cliente) => {
    for (const rol of datos.roles) {
      const { rows } = await cliente.query(
        `SELECT rp.permiso_clave,rp.alcance FROM rol_permiso rp
        JOIN rol r ON r.id=rp.rol_id WHERE r.empresa_id IS NULL AND r.clave=$1`,
        [rol.clave],
      );
      assert.deepEqual(
        Object.fromEntries(rows.map((p) => [p.permiso_clave, p.alcance])),
        rol.permisos,
      );
    }
    const contador = datos.roles.find((r) => r.clave === 'contador');
    assert.ok(contador);
    for (const clave of [
      'ventas.cotizar',
      'ventas.emitir',
      'cobranza.cobrar',
      'ventas.cancelar',
      'cobranza.cancelar',
    ]) {
      assert.equal(Object.hasOwn(contador.permisos, clave), false);
    }
    const vendedor = datos.roles.find((r) => r.clave === 'vendedor');
    assert.ok(vendedor);
    assert.equal(Object.hasOwn(vendedor.permisos, 'cobranza.cobrar'), false);
  });
});

test('la siembra crea seis unidades, cuatro impuestos y seis métodos de pago', async () => {
  await comoMigrador(async (cliente) => {
    const { rows } = await cliente.query(`SELECT
      (SELECT count(*)::int FROM unidad_medida) AS unidades,
      (SELECT count(*)::int FROM impuesto WHERE empresa_id IS NULL) AS impuestos,
      (SELECT count(*)::int FROM metodo_pago) AS metodos,
      (SELECT tasa::text FROM impuesto WHERE empresa_id IS NULL AND clave='exento') AS exento`);
    assert.deepEqual(rows, [{ unidades: 6, impuestos: 4, metodos: 6, exento: null }]);
    assert.equal((await cliente.query('SELECT * FROM mfa_metodo')).rowCount, 0);
    assert.equal((await cliente.query('SELECT * FROM cobro_suscripcion')).rowCount, 0);
  });
});

test('el contexto real de la API usa Prisma como nucleo_app y revierte sus datos', async () => {
  const entorno = await cargarEntornoLocal();
  const url = validarUrlLocal(entorno.DATABASE_URL, 'nucleo_app', 'nucleo_dev');
  url.pathname = '/nucleo_test';
  const previoModo = process.env['NODE_ENV'];
  const previaConexion = process.env['DATABASE_URL'];
  process.env['NODE_ENV'] = 'test';
  process.env['DATABASE_URL'] = url.href;
  /** @type {Awaited<ReturnType<typeof import('../apps/api/src/bootstrap.js').crearApi>> | undefined} */
  let app;
  try {
    /** @type {typeof import('../apps/api/src/bootstrap.js')} */
    const bootstrap = await import(
      pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/bootstrap.js')).href
    );
    /** @type {typeof import('../apps/api/src/common/prisma.js')} */
    const moduloPrisma = await import(
      pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/common/prisma.js')).href
    );
    app = await bootstrap.crearApi();
    await app.init();
    const prisma = app.get(moduloPrisma.PrismaService).cliente;
    const identidad =
      await prisma.$queryRaw`SELECT current_user AS rol, current_database() AS base`;
    assert.deepEqual(identidad, [{ rol: 'nucleo_app', base: 'nucleo_test' }]);
    assert.deepEqual(
      (await prisma.plan.findMany({ orderBy: { orden: 'asc' }, select: { clave: true } })).map(
        (p) => p.clave,
      ),
      ['gratis', 'inicio', 'negocio', 'crece'],
    );
    const revertir = new Error('Reversión de los datos sintéticos.');
    let empresaPrueba = '';
    await assert.rejects(
      prisma.$transaction(async (tx) => {
        const filas = await tx.$queryRaw`SELECT uuidv7()::text AS id`;
        const empresa = /** @type {{id:string}[]} */ (filas)[0]?.id;
        assert.ok(empresa);
        empresaPrueba = empresa;
        await tx.$queryRaw`SELECT set_config('app.empresa_id', ${empresa}, true)`;
        await tx.empresa.create({
          data: {
            id: empresa,
            slug: `prisma-${empresa}`,
            nombre_comercial: 'Negocio Prisma de prueba',
          },
        });
        await tx.archivo.create({
          data: {
            empresa_id: empresa,
            categoria: 'pdf',
            nombre_original: 'prueba.pdf',
            mime: 'application/pdf',
            tamano_bytes: 12n,
            sha256: '0'.repeat(64),
            ruta_storage: 'pruebas/prisma',
          },
        });
        assert.equal(await tx.archivo.count(), 1);
        const clienteSync = await tx.cliente.create({
          data: {
            empresa_id: empresa,
            tipo: 'persona',
            nombre: 'Cliente Prisma sintético',
            saldo_cache: '-0.01',
            limite_credito: '999999999999.99',
          },
        });
        assert.equal(clienteSync.saldo_cache.toFixed(2), '-0.01');
        assert.equal(clienteSync.limite_credito?.toFixed(2), '999999999999.99');
        const contacto = await tx.contacto.create({
          data: {
            empresa_id: empresa,
            cliente_id: clienteSync.id,
            nombre: 'Contacto Prisma sintético',
          },
        });
        const direccion = await tx.direccion.create({
          data: {
            empresa_id: empresa,
            cliente_id: clienteSync.id,
            tipo: 'entrega',
            calle: 'Calle sintética',
            cp: '00001',
          },
        });
        const etiqueta = await tx.etiqueta.create({
          data: { empresa_id: empresa, nombre: 'Etiqueta Prisma sintética' },
        });
        const enlace = await tx.clienteEtiqueta.create({
          data: { empresa_id: empresa, cliente_id: clienteSync.id, etiqueta_id: etiqueta.id },
        });
        const conRelaciones = await tx.cliente.findUniqueOrThrow({
          where: { empresa_id_id: { empresa_id: empresa, id: clienteSync.id } },
          include: {
            contactos: true,
            direcciones: true,
            etiquetas: { include: { etiqueta: true } },
          },
        });
        assert.deepEqual(
          conRelaciones.contactos.map((fila) => fila.id),
          [contacto.id],
        );
        assert.deepEqual(
          conRelaciones.direcciones.map((fila) => fila.id),
          [direccion.id],
        );
        assert.deepEqual(
          conRelaciones.etiquetas.map((fila) => [fila.id, fila.etiqueta.id]),
          [[enlace.id, etiqueta.id]],
        );
        assert.deepEqual(contacto.versiones_campos, {
          cliente_id: 1,
          nombre: 1,
          puesto: 1,
          correo: 1,
          telefono: 1,
          whatsapp: 1,
          es_principal: 1,
        });
        assert.equal(direccion.cp, '00001');
        const resultado = {
          op_id: clienteSync.id,
          estado: 'ok',
          entidad: 'cliente',
          entidad_id: clienteSync.id,
          version: 1,
          datos: { nombre: clienteSync.nombre },
        };
        await tx.operacionSync.create({
          data: {
            empresa_id: empresa,
            op_id: clienteSync.id,
            tipo: 'cliente.crear',
            entidad_tipo: 'cliente',
            entidad_id: clienteSync.id,
            resultado: 'ok',
            resultado_json: resultado,
          },
        });
        const guardada = await tx.operacionSync.findUniqueOrThrow({
          where: { empresa_id_op_id: { empresa_id: empresa, op_id: clienteSync.id } },
        });
        assert.deepEqual(guardada.resultado_json, resultado);
        await tx.$queryRaw`SELECT set_config('app.empresa_id', '', true)`;
        assert.equal(await tx.archivo.count(), 0);
        assert.equal(await tx.cliente.count(), 0);
        assert.equal(await tx.operacionSync.count(), 0);
        assert.equal(await tx.contacto.count(), 0);
        assert.equal(await tx.direccion.count(), 0);
        assert.equal(await tx.etiqueta.count(), 0);
        assert.equal(await tx.clienteEtiqueta.count(), 0);
        throw revertir;
      }),
      (error) => error === revertir,
    );
    assert.equal(await prisma.archivo.count(), 0);
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('app.empresa_id', ${empresaPrueba}, true)`;
      assert.equal(await tx.empresa.count({ where: { id: empresaPrueba } }), 0);
      assert.equal(await tx.cliente.count(), 0);
      assert.equal(await tx.operacionSync.count(), 0);
      assert.equal(await tx.contacto.count(), 0);
      assert.equal(await tx.direccion.count(), 0);
      assert.equal(await tx.etiqueta.count(), 0);
      assert.equal(await tx.clienteEtiqueta.count(), 0);
    });
  } finally {
    await app?.close();
    if (previoModo === undefined) delete process.env['NODE_ENV'];
    else process.env['NODE_ENV'] = previoModo;
    if (previaConexion === undefined) delete process.env['DATABASE_URL'];
    else process.env['DATABASE_URL'] = previaConexion;
  }
});
