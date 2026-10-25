import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  crearId,
  authAccesoRespuestaSchema,
  inventarioComprobacionSchema,
  movimientoRespuestaSchema,
} from '../packages/shared/dist/index.js';
import { cliente, cuentaVerificada, empresaDelCorreo, post } from './auth-fixture.mjs';
import { iniciar, enEmpresa, error } from './crm-fixture.mjs';
import { productosStock, moverStock } from './inventario-api-fixture.mjs';
/** @type {Record<string,string>} */ const rutas = {
  entrada: 'entradas',
  salida: 'salidas',
  merma: 'mermas',
  ajuste: 'ajustes',
  reverso: 'reversos',
};
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {unknown} comando @param {string|null} clave */
const comprobar = (p, comando, clave) => moverStock(p, 'comprobar', { comando }, clave);
for (const tipo of /** @type {const} */ (['entrada', 'salida', 'merma', 'ajuste', 'reverso']))
  test('comprobación de solo lectura para ' + tipo, async () => {
    const p = await iniciar('dueno', 'negocio'),
      s = await productosStock(p, 1, '0', '5.000'),
      clave = crearId(),
      ubicacion = { almacen_id: s.almacen_id, producto_id: s.ids[0] },
      motivo = 'Captura sintética';
    let entrada;
    if (tipo === 'reverso') {
      const r = await moverStock(p, 'entradas', { ...ubicacion, cantidad: '0.001', motivo });
      assert.equal(r.status, 201);
      entrada = { movimiento_id: movimientoRespuestaSchema.parse(await r.json()).id, motivo };
    } else if (tipo === 'ajuste') entrada = { ...ubicacion, cantidad_final: '2.001', motivo };
    else
      entrada = {
        ...ubicacion,
        cantidad: '0.001',
        motivo,
        ...(tipo === 'entrada' ? { costo_unitario: '2.01' } : {}),
      };
    const comando = { tipo, entrada };
    await error(await comprobar(p, comando, clave), 404, 'NO_ENCONTRADO');
    const creado = await moverStock(p, rutas[tipo] ?? '', entrada, clave);
    assert.equal(creado.status, 201, await creado.clone().text());
    const movimiento = movimientoRespuestaSchema.parse(await creado.json());
    const antes = await enEmpresa(p.cuenta.id, () =>
      cliente.query(
        "SELECT cantidad::text,version,(SELECT count(*)::int FROM bitacora_auditoria WHERE empresa_id=$1 AND entidad_tipo='movimiento_inventario') auditorias FROM existencia WHERE empresa_id=$1",
        [p.cuenta.id],
      ),
    );
    const r = await comprobar(p, comando, clave);
    assert.equal(r.status, 200, await r.clone().text());
    assert.equal(r.headers.get('cache-control'), 'private, no-store');
    const d = inventarioComprobacionSchema.parse(await r.json());
    assert.deepEqual(d, { movimiento, captura_coincide: true });
    assert.equal('solicitud_hash' in d.movimiento, false);
    const corregida = { tipo, entrada: { ...entrada, motivo: 'Captura corregida' } };
    const distinta = await comprobar(p, corregida, clave);
    assert.equal(distinta.status, 200);
    assert.deepEqual(inventarioComprobacionSchema.parse(await distinta.json()), {
      movimiento,
      captura_coincide: false,
    });
    await error(
      await moverStock(p, rutas[tipo] ?? '', corregida.entrada, clave),
      409,
      'ESTADO_INVALIDO',
    );
    const despues = await enEmpresa(p.cuenta.id, () =>
      cliente.query(
        "SELECT cantidad::text,version,(SELECT count(*)::int FROM bitacora_auditoria WHERE empresa_id=$1 AND entidad_tipo='movimiento_inventario') auditorias FROM existencia WHERE empresa_id=$1",
        [p.cuenta.id],
      ),
    );
    assert.deepEqual(despues.rows, antes.rows);
  });
test('comprobar conserva lectura sin escritura y valida acceso, cuerpo y empresa', async () => {
  const p = await iniciar('caja_almacen', 'negocio'),
    s = await productosStock(p),
    clave = crearId(),
    entrada = {
      almacen_id: s.almacen_id,
      producto_id: s.ids[0],
      cantidad: '0.001',
      motivo: 'Captura de almacén',
    },
    comando = { tipo: 'entrada', entrada };
  assert.equal((await moverStock(p, 'entradas', entrada, clave)).status, 201);
  await error(await comprobar(p, comando, null), 400, 'VALIDACION');
  await error(
    await comprobar(p, { ...comando, entrada: { ...entrada, empresa_id: crearId() } }, clave),
    400,
    'VALIDACION',
  );
  const b = await iniciar('dueno', 'negocio');
  await error(await comprobar(b, comando, clave), 404, 'NO_ENCONTRADO');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  const r = await comprobar(p, comando, clave);
  assert.equal(r.status, 200);
  const d = inventarioComprobacionSchema.parse(await r.json());
  assert.equal(d.captura_coincide, true);
  assert.equal('costo_unitario' in d.movimiento, false);
  await error(await moverStock(p, 'entradas', entrada, clave), 403, 'SIN_PERMISO');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='inicio') WHERE empresa_id=$1",
      [p.cuenta.id],
    ),
  );
  await error(await comprobar(p, comando, clave), 403, 'CAPACIDAD_NO_DISPONIBLE');
});
test('otra membresía del negocio no puede comprobar una clave ajena', async () => {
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
    ),
    membresia_id = String(m.rows[0].id);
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
  const segundo = {
    cuenta: { ...p.cuenta, membresia_id, usuario_id: b.usuario_id },
    token: authAccesoRespuestaSchema.parse(await cambio.json()).access_token,
  };
  const clave = crearId(),
    entrada = {
      almacen_id: s.almacen_id,
      producto_id: s.ids[0],
      cantidad: '0.001',
      motivo: 'Entrada del autor',
    };
  assert.equal((await moverStock(p, 'entradas', entrada, clave)).status, 201);
  await error(
    await comprobar(segundo, { tipo: 'entrada', entrada }, clave),
    409,
    'ESTADO_INVALIDO',
  );
});
test('confirmaciones concurrentes con una creación no duplican existencia ni auditoría', async () => {
  const p = await iniciar('dueno', 'negocio'),
    s = await productosStock(p),
    clave = crearId(),
    entrada = {
      almacen_id: s.almacen_id,
      producto_id: s.ids[0],
      cantidad: '0.001',
      motivo: 'Entrada concurrente',
    },
    comando = { tipo: 'entrada', entrada };
  const r = await Promise.all([
    moverStock(p, 'entradas', entrada, clave),
    ...Array.from({ length: 5 }, () => comprobar(p, comando, clave)),
  ]);
  assert.equal(r[0]?.status, 201);
  for (const d of r.slice(1)) assert.ok([200, 404].includes(d.status), await d.clone().text());
  assert.equal((await comprobar(p, comando, clave)).status, 200);
  const d = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT cantidad::text,(SELECT count(*)::int FROM movimiento_inventario WHERE empresa_id=$1) movimientos,(SELECT count(*)::int FROM bitacora_auditoria WHERE empresa_id=$1 AND entidad_tipo='movimiento_inventario') auditorias FROM existencia WHERE empresa_id=$1",
      [p.cuenta.id],
    ),
  );
  assert.deepEqual(d.rows, [{ cantidad: '0.001', movimientos: 1, auditorias: 1 }]);
});
