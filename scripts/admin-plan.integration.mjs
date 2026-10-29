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

test('POST /admin/cambiar-plan rechaza peticiones sin autenticación con 401', async () => {
  const urlBase = origen.replace(/\/auth$/, '');
  const res = await fetch(`${urlBase}/admin/cambiar-plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      empresa_id: '0199ab00-0000-7000-8000-000000000001',
      plan_clave: 'negocio',
      motivo: 'Intento sin sesion',
    }),
  });
  assert.equal(res.status, 401);
  /** @type {Record<string, any>} */
  const problema = await res.json();
  assert.equal(problema['code'], 'NO_AUTENTICADO');
});

test('POST /admin/cambiar-plan rechaza rol sin permiso plan.administrar con 403', async () => {
  const { cuenta, tokens } = await iniciarSesion();
  const urlBase = origen.replace(/\/auth$/, '');

  // Modificar el rol de la membresía en BD a vendedor (sin plan.administrar)
  const resRol = await cliente.query(
    "SELECT id FROM rol WHERE clave = 'vendedor' AND es_sistema = true",
  );
  assert.ok(resRol.rows.length > 0);
  const vendedorRolId = /** @type {Record<string, any>} */ (resRol.rows[0])['id'];

  const actualizacion = await enEmpresa(
    cuenta.id,
    'UPDATE membresia SET rol_id = $1 WHERE empresa_id = $2 RETURNING id',
    [vendedorRolId, cuenta.id],
  );
  assert.equal(actualizacion.rows.length, 1);

  const res = await fetch(`${urlBase}/admin/cambiar-plan`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokens.access_token}`,
    },
    body: JSON.stringify({
      empresa_id: cuenta.id,
      plan_clave: 'negocio',
      motivo: 'Intento de vendedor',
    }),
  });

  // Al no coincidir el rol o carecer de plan.administrar, debe rechazarse con 403 o 401
  assert.ok([401, 403].includes(res.status));
  /** @type {Record<string, any>} */
  const problema = await res.json();
  assert.ok(['SIN_PERMISO', 'NO_AUTENTICADO'].includes(problema['code']));
});

test('POST /admin/cambiar-plan cambia plan a negocio, actualiza derechos y audita', async () => {
  const { cuenta, tokens } = await iniciarSesion();
  const urlBase = origen.replace(/\/auth$/, '');

  const res = await fetch(`${urlBase}/admin/cambiar-plan`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokens.access_token}`,
    },
    body: JSON.stringify({
      empresa_id: cuenta.id,
      plan_clave: 'negocio',
      motivo: 'Actualización autorizada de prueba',
    }),
  });

  assert.equal(res.status, 200);
  /** @type {Record<string, any>} */
  const cuerpo = await res.json();
  assert.equal(cuerpo['empresa_id'], cuenta.id);
  assert.equal(cuerpo['plan_anterior'], 'gratis');
  assert.equal(cuerpo['plan_nuevo'], 'negocio');
  assert.ok(cuerpo['capacidades'].includes('inventario'));
  assert.ok(cuerpo['capacidades'].includes('ventas'));
  assert.ok(cuerpo['capacidades'].includes('crm'));
  assert.equal(cuerpo['limites'].usuarios, 8);
  assert.equal(cuerpo['limites'].productos, 2000);

  // Verificar en base de datos la auditoría bajo RLS
  const resAuditoria = await enEmpresa(
    cuenta.id,
    "SELECT * FROM bitacora_auditoria WHERE empresa_id = $1 AND accion = 'cambio_plan'",
    [cuenta.id],
  );
  assert.equal(resAuditoria.rows.length, 1);
  const filaAuditoria = /** @type {Record<string, any>} */ (resAuditoria.rows[0]);
  assert.ok(filaAuditoria);
  assert.equal(filaAuditoria['entidad_tipo'], 'suscripcion');
  assert.equal(filaAuditoria['cambios'].plan_anterior, 'gratis');
  assert.equal(filaAuditoria['cambios'].plan_nuevo, 'negocio');
  assert.equal(filaAuditoria['cambios'].motivo, 'Actualización autorizada de prueba');
});

test('POST /admin/cambiar-plan baja de plan a gratis sin borrar datos existentes', async () => {
  const { cuenta, tokens } = await iniciarSesion();
  const urlBase = origen.replace(/\/auth$/, '');

  // Subir primero a negocio
  const subida = await fetch(`${urlBase}/admin/cambiar-plan`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokens.access_token}`,
    },
    body: JSON.stringify({
      empresa_id: cuenta.id,
      plan_clave: 'negocio',
      motivo: 'Subida previa',
    }),
  });
  assert.equal(subida.status, 200);

  // Crear un cliente en la base
  const resCliente = await enEmpresa(
    cuenta.id,
    `INSERT INTO cliente(empresa_id, nombre, tipo)
     VALUES ($1, 'Cliente De Prueba', 'persona')
     RETURNING id`,
    [cuenta.id],
  );
  const filaCliente = /** @type {Record<string, any>} */ (resCliente.rows[0]);
  assert.ok(filaCliente);
  const clienteId = filaCliente['id'];

  // Bajar de plan a gratis
  const bajada = await fetch(`${urlBase}/admin/cambiar-plan`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokens.access_token}`,
    },
    body: JSON.stringify({
      empresa_id: cuenta.id,
      plan_clave: 'gratis',
      motivo: 'Regreso al plan gratuito',
    }),
  });
  assert.equal(bajada.status, 200);
  /** @type {Record<string, any>} */
  const cuerpoBajada = await bajada.json();
  assert.equal(cuerpoBajada['plan_anterior'], 'negocio');
  assert.equal(cuerpoBajada['plan_nuevo'], 'gratis');
  assert.ok(!cuerpoBajada['capacidades'].includes('inventario'));

  // Verificar que el cliente NO fue borrado
  const resVerificacion = await enEmpresa(
    cuenta.id,
    'SELECT id, nombre, eliminado_en FROM cliente WHERE id = $1',
    [clienteId],
  );
  assert.equal(resVerificacion.rows.length, 1);
  const filaVerificacion = /** @type {Record<string, any>} */ (resVerificacion.rows[0]);
  assert.ok(filaVerificacion);
  assert.equal(filaVerificacion['eliminado_en'], null);
});

test('POST /admin/cambiar-plan responde 404 si la empresa no existe', async () => {
  const { tokens } = await iniciarSesion();
  const urlBase = origen.replace(/\/auth$/, '');

  const res = await fetch(`${urlBase}/admin/cambiar-plan`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokens.access_token}`,
    },
    body: JSON.stringify({
      empresa_id: '0199ab00-0000-7000-8000-000000000099',
      plan_clave: 'negocio',
      motivo: 'Empresa inexistente',
    }),
  });
  assert.equal(res.status, 404);
  /** @type {Record<string, any>} */
  const problema = await res.json();
  assert.equal(problema['code'], 'NO_ENCONTRADO');
});

test('POST /admin/cambiar-plan responde 400 si los datos son inválidos', async () => {
  const { cuenta, tokens } = await iniciarSesion();
  const urlBase = origen.replace(/\/auth$/, '');

  const res = await fetch(`${urlBase}/admin/cambiar-plan`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokens.access_token}`,
    },
    body: JSON.stringify({
      empresa_id: cuenta.id,
      plan_clave: 'plan_invalido',
      motivo: 'Plan que no existe en el catálogo',
    }),
  });
  assert.equal(res.status, 400);
  /** @type {Record<string, any>} */
  const problema = await res.json();
  assert.equal(problema['code'], 'VALIDACION');
});

test('cambiarPlanCli ejecuta cambio de plan por UUID exitosamente', async () => {
  const { cuenta } = await iniciarSesion();

  const resultado = await cambiarPlanCli(
    [cuenta.id, 'inicio', 'Actualización por CLI de prueba', '--test'],
    cliente,
  );

  assert.equal(resultado.empresa_id, cuenta.id);
  assert.equal(resultado.plan_anterior, 'gratis');
  assert.equal(resultado.plan_nuevo, 'inicio');
  assert.ok(resultado.capacidades.includes('crm'));
  assert.ok(resultado.capacidades.includes('crm_avanzado'));

  // Verificar en base de datos
  const resAuditoria = await enEmpresa(
    cuenta.id,
    "SELECT * FROM bitacora_auditoria WHERE empresa_id = $1 AND accion = 'cambio_plan'",
    [cuenta.id],
  );
  assert.ok(resAuditoria.rows.length >= 1);
});

test('cambiarPlanCli ejecuta cambio de plan por nombre de empresa', async () => {
  const { cuenta } = await iniciarSesion();

  const resEmpresa = await enEmpresa(
    cuenta.id,
    'SELECT nombre_comercial FROM empresa WHERE id = $1',
    [cuenta.id],
  );
  const nombreEmpresa = /** @type {Record<string, any>} */ (resEmpresa.rows[0])['nombre_comercial'];

  await cliente.query("SELECT set_config('app.empresa_id', $1, false)", [cuenta.id]);

  const resultado = await cambiarPlanCli(
    [nombreEmpresa, 'crece', 'Subida al plan Crece', '--test'],
    cliente,
  );

  assert.equal(resultado.empresa_id, cuenta.id);
  assert.equal(resultado.plan_nuevo, 'crece');
  assert.ok(resultado.capacidades.includes('soporte_prioritario'));
});
