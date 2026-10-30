import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cliente, cuentaVerificada, empresaDelCorreo, origen, post } from './auth-fixture.mjs';
import { cambiarPlanCli } from './admin-cambiar-plan.mjs';

async function iniciarSesion() {
  const datos = await cuentaVerificada();
  const respuesta = await post(
    'login',
    { correo: datos.correo, password: datos.password },
    { 'X-Client': 'native' },
  );
  assert.equal(respuesta.status, 200);
  /** @type {{ access_token: string }} */
  const tokens = await respuesta.json();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  return { cuenta, tokens, correo: datos.correo };
}

/**
 * @param {string} empresaId
 * @param {string} consulta
 * @param {unknown[]} [params]
 * @returns {Promise<import('pg').QueryResult<Record<string, any>>>}
 */
async function enEmpresa(empresaId, consulta, params = []) {
  await cliente.query('BEGIN');
  try {
    await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [empresaId]);
    const res = await cliente.query(consulta, params);
    await cliente.query('COMMIT');
    return res;
  } catch (err) {
    await cliente.query('ROLLBACK');
    throw err;
  }
}

test('T8.5 Integral: cambio de plan activa y desactiva modulos al instante y bajar de plan no borra datos', async () => {
  const { cuenta, tokens } = await iniciarSesion();
  const urlBase = origen.replace(/\/auth$/, '');

  // 1. Inicialmente la empresa está en plan gratis por omisión
  // Verificar que en plan gratis, panel y ventas están desactivados al instante
  const resPanelGratis = await fetch(`${urlBase}/panel/resumen`, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  assert.equal(resPanelGratis.status, 403);
  /** @type {Record<string, any>} */
  const probPanelGratis = await resPanelGratis.json();
  assert.equal(probPanelGratis['code'], 'CAPACIDAD_NO_DISPONIBLE');

  const resCotizGratis = await fetch(`${urlBase}/cotizaciones`, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  assert.equal(resCotizGratis.status, 403);
  /** @type {Record<string, any>} */
  const probCotizGratis = await resCotizGratis.json();
  assert.equal(probCotizGratis['code'], 'CAPACIDAD_NO_DISPONIBLE');

  // 2. Subir a plan 'negocio': activa módulos crm, ventas, inventario y panel al instante
  await cambiarPlanCli(
    [cuenta.id, 'negocio', 'Prueba integral upgrade negocio', '--test'],
    cliente,
  );

  // Comprobar que panel ahora responde 200 al instante
  const resPanelNegocio = await fetch(`${urlBase}/panel/resumen`, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  assert.equal(resPanelNegocio.status, 200);

  // Comprobar que cotizaciones ahora responde 200 al instante
  const resCotizNegocio = await fetch(`${urlBase}/cotizaciones`, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  assert.equal(resCotizNegocio.status, 200);

  // 3. Crear datos en la empresa: cliente y producto
  const insCliente = await enEmpresa(
    cuenta.id,
    `INSERT INTO cliente(empresa_id, tipo, nombre)
     VALUES($1, 'persona', 'Cliente Permanencia') RETURNING id::text`,
    [cuenta.id],
  );
  const clienteId = insCliente.rows[0]?.id;
  assert.ok(clienteId);

  const insProducto = await enEmpresa(
    cuenta.id,
    `INSERT INTO producto(empresa_id, nombre, tipo, categoria_id, unidad_id, impuesto_id,
       precio_venta, precio_incluye_iva, costo, controla_inventario, stock_minimo)
     SELECT $1, 'Producto Permanencia', 'producto', NULL, u.id, i.id, 150.00, true, 10.00, true, 1.000
     FROM unidad_medida u CROSS JOIN impuesto i
     WHERE u.clave_sat='H87' AND i.empresa_id IS NULL AND i.clave='iva_16'
     RETURNING id::text`,
    [cuenta.id],
  );
  const productoId = insProducto.rows[0]?.id;
  assert.ok(productoId);

  // 4. Bajar de plan a 'gratis': desactiva ventas, inventario y panel al instante
  await cambiarPlanCli(
    [cuenta.id, 'gratis', 'Prueba integral downgrade gratis', '--test'],
    cliente,
  );

  // Verificar que panel y ventas vuelven a dar 403 CAPACIDAD_NO_DISPONIBLE al instante
  const resPanelPostBaja = await fetch(`${urlBase}/panel/resumen`, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  assert.equal(resPanelPostBaja.status, 403);

  const resCotizPostBaja = await fetch(`${urlBase}/cotizaciones`, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  assert.equal(resCotizPostBaja.status, 403);

  // 5. Verificar que bajar de plan NO borra datos:
  // a) Comprobación en base de datos: el cliente y el producto siguen existiendo intactos
  const checkCliente = await enEmpresa(
    cuenta.id,
    `SELECT id, nombre, eliminado_en FROM cliente WHERE empresa_id=$1 AND id=$2::uuid`,
    [cuenta.id, clienteId],
  );
  assert.equal(checkCliente.rows.length, 1);
  assert.equal(checkCliente.rows[0]?.nombre, 'Cliente Permanencia');
  assert.equal(checkCliente.rows[0]?.eliminado_en, null);

  const checkProducto = await enEmpresa(
    cuenta.id,
    `SELECT id, nombre, eliminado_en FROM producto WHERE empresa_id=$1 AND id=$2::uuid`,
    [cuenta.id, productoId],
  );
  assert.equal(checkProducto.rows.length, 1);
  assert.equal(checkProducto.rows[0]?.nombre, 'Producto Permanencia');
  assert.equal(checkProducto.rows[0]?.eliminado_en, null);

  // b) La empresa en plan gratis aún puede consultar su catálogo básico de clientes
  const resClientes = await fetch(`${urlBase}/clientes`, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  assert.equal(resClientes.status, 200);
  /** @type {{ datos: Array<{ nombre: string }> }} */
  const clientesLista = await resClientes.json();
  const nombresClientes = clientesLista.datos.map((c) => c.nombre);
  assert.ok(nombresClientes.includes('Cliente Permanencia'));

  // c) La empresa puede exportar todos sus datos completos aun estando en plan gratis
  const resExp = await fetch(`${urlBase}/exportaciones`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokens.access_token}`,
    },
    body: JSON.stringify({ tipo: 'empresa_completa' }),
  });
  assert.equal(resExp.status, 201);
  /** @type {Record<string, any>} */
  const expData = await resExp.json();
  assert.equal(expData['estado'], 'lista');

  const resDescarga = await fetch(`${urlBase}/exportaciones/${expData['id']}/descarga`, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  assert.equal(resDescarga.status, 200);
  /** @type {Record<string, any>} */
  const paqueteDescarga = await resDescarga.json();
  assert.ok(paqueteDescarga['datos']?.['clientes']);
  assert.ok(paqueteDescarga['datos']?.['productos']);
  const nomProds = paqueteDescarga['datos']['productos'].map(
    /** @param {{ nombre: string }} p */ (p) => p.nombre,
  );
  assert.ok(nomProds.includes('Producto Permanencia'));

  // 6. Volver a subir de plan a 'crece': reactiva módulos inmediatamente
  await cambiarPlanCli([cuenta.id, 'crece', 'Upgrade a crece', '--test'], cliente);

  const resPanelCrece = await fetch(`${urlBase}/panel/resumen`, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  assert.equal(resPanelCrece.status, 200);

  const resCotizCrece = await fetch(`${urlBase}/cotizaciones`, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  assert.equal(resCotizCrece.status, 200);
});
