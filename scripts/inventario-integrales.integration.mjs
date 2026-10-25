import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import {
  crearId,
  existenciasListaSchema,
  authAccesoRespuestaSchema,
} from '../packages/shared/dist/index.js';
import { app, cliente, cuentaVerificada, empresaDelCorreo, post } from './auth-fixture.mjs';
import { iniciar, pedir, enEmpresa, error } from './crm-fixture.mjs';
import { productosStock, moverStock } from './inventario-api-fixture.mjs';
const req = createRequire(new URL('../apps/api/package.json', import.meta.url));
/** @type {typeof import('../apps/api/src/common/prisma.js')} */ const { PrismaService } =
  req('./dist/common/prisma.js');
/** @type {typeof import('../apps/api/src/inventario/verificar-inventario.service.js')} */ const {
  VerificarInventarioService,
} = req('./dist/inventario/verificar-inventario.service.js');
test('la proyección conserva UUID canónico aunque la consulta use mayúsculas', async () => {
  const p = await iniciar('dueno', 'negocio'),
    s = await productosStock(p),
    r = await pedir(
      'GET',
      `inventario/existencias?almacen_id=${s.almacen_id.toUpperCase()}&producto_id=${s.ids[0]?.toUpperCase()}`,
      p.token,
    );
  assert.equal(r.status, 200, await r.clone().text());
  const d = existenciasListaSchema.parse(await r.json());
  assert.equal(d.datos[0]?.almacen_id, s.almacen_id);
  assert.equal(d.datos[0]?.producto_id, s.ids[0]);
});
test('los extremos se ajustan por movimientos válidos y no se desborda el libro', async () => {
  const p = await iniciar('dueno', 'negocio'),
    maximo = '99999999999.999';
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE empresa SET permite_stock_negativo=true WHERE id=$1', [p.cuenta.id]),
  );
  const s = await productosStock(p, 1, null, '-' + maximo),
    e = {
      almacen_id: s.almacen_id,
      producto_id: s.ids[0],
      cantidad_final: maximo,
      motivo: 'Conteo de frontera sintético',
    };
  await error(await moverStock(p, 'ajustes', e), 409, 'ESTADO_INVALIDO');
  assert.equal((await moverStock(p, 'ajustes', { ...e, cantidad_final: '0' })).status, 201);
  assert.equal((await moverStock(p, 'ajustes', e)).status, 201);
  await error(
    await moverStock(p, 'entradas', {
      almacen_id: s.almacen_id,
      producto_id: s.ids[0],
      cantidad: '0.001',
      motivo: 'Exceso sintético',
    }),
    409,
    'ESTADO_INVALIDO',
  );
  const d = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT cantidad::text FROM existencia WHERE empresa_id=$1', [p.cuenta.id]),
  );
  assert.equal(d.rows[0].cantidad, maximo);
});
test('el verificador no mezcla libro y caché durante veinte entradas concurrentes', async () => {
  const p = await iniciar('dueno', 'negocio'),
    s = await productosStock(p, 1, '0.000', '1.001'),
    v = new VerificarInventarioService(app.get(PrismaService));
  const movimientos = Array.from({ length: 20 }, () =>
      moverStock(p, 'entradas', {
        almacen_id: s.almacen_id,
        producto_id: s.ids[0],
        cantidad: '0.001',
        motivo: 'Entrada concurrente con revisión',
      }),
    ),
    revisiones = Array.from({ length: 4 }, () => v.procesar({ empresa_id: p.cuenta.id }));
  const [respuestas, revisadas] = await Promise.all([
    Promise.all(movimientos),
    Promise.all(revisiones),
  ]);
  for (const r of respuestas) assert.equal(r.status, 201, await r.clone().text());
  assert.equal(
    revisadas.reduce((n, x) => n + x.diferencias, 0),
    0,
  );
  assert.equal((await v.procesar({ empresa_id: p.cuenta.id })).diferencias, 0);
  const d = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT cantidad::text FROM existencia WHERE empresa_id=$1', [p.cuenta.id]),
  );
  assert.equal(d.rows[0].cantidad, '1.021');
});
test('la revisión incluye productos archivados y que dejaron de controlar inventario', async () => {
  const p = await iniciar('dueno', 'negocio');
  await productosStock(p, 1, '0.000', '1.001');
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query(
      'UPDATE producto SET activo=false,eliminado_en=now(),controla_inventario=false WHERE empresa_id=$1',
      [p.cuenta.id],
    );
    await cliente.query('UPDATE existencia SET cantidad=2 WHERE empresa_id=$1', [p.cuenta.id]);
  });
  const v = new VerificarInventarioService(app.get(PrismaService));
  assert.deepEqual(await v.procesar({ empresa_id: p.cuenta.id }), {
    productos: 1,
    diferencias: 1,
    cursor: null,
  });
});
test('una clave aceptada no puede reutilizarse por otra membresía del mismo negocio', async () => {
  const p = await iniciar('dueno', 'negocio'),
    s = await productosStock(p),
    datos = await cuentaVerificada(),
    b = await empresaDelCorreo(datos.correo);
  assert.ok(b);
  const m = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO membresia(empresa_id,usuario_id,rol_id) SELECT $1,$2,id FROM rol WHERE empresa_id IS NULL AND clave='caja_almacen' RETURNING id",
      [p.cuenta.id, b.usuario_id],
    ),
  );
  const membresia_id = String(m.rows[0].id);
  const login = await post(
    'login',
    { correo: datos.correo, password: datos.password },
    { 'X-Client': 'native' },
  );
  assert.equal(login.status, 200);
  const tokens = authAccesoRespuestaSchema.parse(await login.json());
  assert.ok(tokens.refresh_token);
  const cambio = await post(
    'cambiar-empresa',
    { membresia_id, refresh_token: tokens.refresh_token },
    { 'X-Client': 'native' },
  );
  assert.equal(cambio.status, 200);
  const otro = authAccesoRespuestaSchema.parse(await cambio.json()),
    segundo = {
      cuenta: { ...p.cuenta, membresia_id, usuario_id: b.usuario_id },
      token: otro.access_token,
    },
    clave = crearId(),
    e = {
      almacen_id: s.almacen_id,
      producto_id: s.ids[0],
      cantidad: '1',
      motivo: 'Entrada ligada al autor',
    };
  assert.equal((await moverStock(p, 'entradas', e, clave)).status, 201);
  await error(await moverStock(segundo, 'entradas', e, clave), 409, 'ESTADO_INVALIDO');
  assert.equal((await moverStock(segundo, 'entradas', e)).status, 201);
});
