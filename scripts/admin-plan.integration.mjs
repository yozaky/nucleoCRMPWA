import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { app, cliente, cuentaVerificada, empresaDelCorreo, origen, post } from './auth-fixture.mjs';
import { cambiarPlanCli } from './admin-cambiar-plan.mjs';

const requireApi = createRequire(new URL('../apps/api/package.json', import.meta.url));
const { ConfigService } = requireApi('@nestjs/config');

/** @param {string} usuarioId */
function autorizarOperador(usuarioId) {
  // Cada prueba tiene su propia aplicación. Restaurar la variable que actualiza ConfigService.
  const anterior = process.env['OPERADORES_PLANES_IDS'];
  try {
    app.get(ConfigService).set('OPERADORES_PLANES_IDS', [usuarioId]);
  } finally {
    if (anterior === undefined) delete process.env['OPERADORES_PLANES_IDS'];
    else process.env['OPERADORES_PLANES_IDS'] = anterior;
  }
}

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

/**
 * @param {string} empresaId
 * @param {string} plan
 * @param {string} motivo
 * @param {string} [token]
 * @param {{periodo_actual_fin?: string, gracia_hasta?: string}} [cobertura]
 */
function cambiarPlan(empresaId, plan, motivo, token, cobertura = {}) {
  return fetch(`${origen.replace(/\/auth$/, '')}/admin/cambiar-plan`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ empresa_id: empresaId, plan_clave: plan, motivo, ...cobertura }),
  });
}

/** @param {string} empresaId */
async function estadoPlan(empresaId) {
  const { rows } = await enEmpresa(
    empresaId,
    `SELECT p.clave, s.version,
       (SELECT count(*)::int FROM bitacora_auditoria
        WHERE empresa_id = s.empresa_id AND accion = 'cambio_plan') AS cambios
     FROM suscripcion s JOIN plan p ON p.id = s.plan_id
     WHERE s.empresa_id = $1::uuid AND s.eliminado_en IS NULL`,
    [empresaId],
  );
  assert.equal(rows.length, 1);
  return rows[0];
}

test('POST /admin/cambiar-plan rechaza peticiones sin autenticación con 401', async () => {
  const res = await cambiarPlan(
    '0199ab00-0000-7000-8000-000000000001',
    'negocio',
    'Intento sin sesión',
  );
  assert.equal(res.status, 401);
  assert.equal((await res.json()).code, 'NO_AUTENTICADO');
});

test('POST /admin/cambiar-plan deniega a un Dueño cambiar el plan de su negocio', async () => {
  const { cuenta, tokens } = await iniciarSesion();
  const antes = await estadoPlan(cuenta.id);
  assert.equal(antes?.['clave'], 'gratis');

  const res = await cambiarPlan(
    cuenta.id,
    'negocio',
    'Prueba de autorización del Dueño',
    tokens.access_token,
  );

  assert.equal(res.status, 403);
  assert.equal((await res.json()).code, 'SIN_PERMISO');
  assert.deepEqual(await estadoPlan(cuenta.id), antes);
});

test('POST /admin/cambiar-plan deniega a un Dueño cambiar el plan de otro negocio', async () => {
  const { cuenta, tokens } = await iniciarSesion();
  const { cuenta: destino } = await iniciarSesion();
  autorizarOperador(destino.usuario_id);
  const antesOrigen = await estadoPlan(cuenta.id);
  const antesDestino = await estadoPlan(destino.id);
  assert.equal(antesDestino?.['clave'], 'gratis');

  const res = await cambiarPlan(
    destino.id,
    'negocio',
    'Prueba de autorización entre negocios',
    tokens.access_token,
  );

  assert.equal(res.status, 403);
  assert.equal((await res.json()).code, 'SIN_PERMISO');
  assert.deepEqual(await estadoPlan(cuenta.id), antesOrigen);
  assert.deepEqual(await estadoPlan(destino.id), antesDestino);
});

test('POST /admin/cambiar-plan permite al operador cambiar otro negocio y registra su identidad', async () => {
  const { cuenta: operador, tokens } = await iniciarSesion();
  const { cuenta: destino } = await iniciarSesion();
  autorizarOperador(operador.usuario_id);
  const antesOperador = await estadoPlan(operador.id);
  const motivo = 'Actualización autorizada de prueba';

  const res = await cambiarPlan(destino.id, 'negocio', motivo, tokens.access_token);

  assert.equal(res.status, 200);
  const cuerpo = await res.json();
  assert.equal(cuerpo.empresa_id, destino.id);
  assert.equal(cuerpo.plan_anterior, 'gratis');
  assert.equal(cuerpo.plan_nuevo, 'negocio');
  for (const capacidad of ['crm', 'ventas', 'inventario']) {
    assert.ok(cuerpo.capacidades.includes(capacidad));
  }
  assert.equal(cuerpo.limites.usuarios, 8);
  assert.equal(cuerpo.limites.productos, 2000);
  assert.deepEqual(await estadoPlan(operador.id), antesOperador);
  assert.equal((await estadoPlan(destino.id))?.['clave'], 'negocio');

  const auditoria = await enEmpresa(
    destino.id,
    "SELECT entidad_tipo, cambios FROM bitacora_auditoria WHERE empresa_id = $1 AND accion = 'cambio_plan'",
    [destino.id],
  );
  assert.equal(auditoria.rows.length, 1);
  const fila = auditoria.rows[0];
  assert.equal(fila?.['entidad_tipo'], 'suscripcion');
  assert.deepEqual(fila?.['cambios'], {
    plan_anterior: 'gratis',
    plan_nuevo: 'negocio',
    motivo,
    operador_usuario_id: operador.usuario_id,
  });
});

test('El operador registra y renueva un periodo; el acceso pasa de gracia a Gratis al terminar', async () => {
  const operador = await iniciarSesion();
  const dueno = await iniciarSesion();
  autorizarOperador(operador.cuenta.usuario_id);
  const base = origen.replace(/\/auth$/, '');
  const cobertura = {
    periodo_actual_fin: new Date(Date.now() + 86_400_000).toISOString(),
    gracia_hasta: new Date(Date.now() + 172_800_000).toISOString(),
  };
  const asignar = (
    /** @type {{periodo_actual_fin?: string, gracia_hasta?: string}} */ fechas,
    token = operador.tokens.access_token,
    plan = 'negocio',
  ) => cambiarPlan(dueno.cuenta.id, plan, 'Cobertura registrada por el operador', token, fechas);
  const consultar = async () => {
    const respuesta = await fetch(`${base}/empresa/suscripcion`, {
      headers: { Authorization: `Bearer ${dueno.tokens.access_token}` },
    });
    assert.equal(respuesta.status, 200);
    return respuesta.json();
  };

  assert.equal((await asignar(cobertura, dueno.tokens.access_token)).status, 403);
  const antes = await estadoPlan(dueno.cuenta.id);
  for (const [fechas, plan] of /** @type {const} */ ([
    [{ periodo_actual_fin: '2000-01-01T00:00:00Z' }, 'negocio'],
    [{ gracia_hasta: cobertura.gracia_hasta }, 'negocio'],
    [{ ...cobertura, gracia_hasta: cobertura.periodo_actual_fin }, 'negocio'],
    [cobertura, 'gratis'],
  ])) {
    const respuesta = await asignar(fechas, operador.tokens.access_token, plan);
    assert.equal(respuesta.status, 400);
    assert.equal((await respuesta.json()).code, 'VALIDACION');
  }
  assert.deepEqual(await estadoPlan(dueno.cuenta.id), antes);

  await enEmpresa(
    dueno.cuenta.id,
    "UPDATE suscripcion SET inicio_en=now()-interval '1 day' WHERE empresa_id=$1",
    [dueno.cuenta.id],
  );
  const valido = await asignar(cobertura);
  assert.equal(valido.status, 200);
  const { suscripcion_id: periodoId } = await valido.json();
  const reintento = await asignar(cobertura);
  assert.equal(reintento.status, 200);
  assert.equal((await reintento.json()).suscripcion_id, periodoId);
  const vigente = await consultar();
  assert.equal(vigente.plan.clave, 'negocio');
  assert.equal(vigente.suscripcion.periodo_actual_fin, cobertura.periodo_actual_fin);
  assert.equal(vigente.suscripcion.gracia_hasta, cobertura.gracia_hasta);

  await enEmpresa(
    dueno.cuenta.id,
    `UPDATE suscripcion SET inicio_en=now()-interval '1 minute',
     periodo_actual_fin=now()-interval '20 seconds' WHERE id=$1`,
    [periodoId],
  );
  const enGracia = await consultar();
  assert.equal(enGracia.plan.clave, 'negocio');
  assert.equal(enGracia.estado_efectivo, 'en_gracia');
  assert.equal(enGracia.modo, 'escritura');
  await enEmpresa(
    dueno.cuenta.id,
    "UPDATE suscripcion SET gracia_hasta=now()-interval '1 second' WHERE id=$1",
    [periodoId],
  );
  const gratis = await consultar();
  assert.equal(gratis.plan.clave, 'gratis');
  assert.equal(gratis.modo, 'escritura');
  assert.equal(gratis.suscripcion.id, periodoId);

  const renovar = await asignar({ periodo_actual_fin: cobertura.gracia_hasta });
  assert.equal(renovar.status, 200);
  assert.notEqual((await renovar.json()).suscripcion_id, periodoId);
  const renovada = await consultar();
  assert.equal(renovada.plan.clave, 'negocio');
  assert.equal(renovada.suscripcion.periodo_actual_fin, cobertura.gracia_hasta);
  assert.equal(renovada.suscripcion.gracia_hasta, null);
  const preservada = await enEmpresa(
    dueno.cuenta.id,
    'SELECT periodo_actual_fin IS NOT NULL AS fin, gracia_hasta IS NOT NULL AS gracia FROM suscripcion WHERE id=$1',
    [periodoId],
  );
  assert.deepEqual(preservada.rows, [{ fin: true, gracia: true }]);
});

test('POST /admin/cambiar-plan permite al operador bajar a Gratis y conserva los datos', async () => {
  const { cuenta, tokens } = await iniciarSesion();
  const { cuenta: integrante } = await iniciarSesion();
  autorizarOperador(cuenta.usuario_id);
  const subida = await cambiarPlan(cuenta.id, 'negocio', 'Subida previa', tokens.access_token);
  assert.equal(subida.status, 200);

  const clientes = await enEmpresa(
    cuenta.id,
    `INSERT INTO cliente (empresa_id, nombre, tipo)
     VALUES ($1, 'Cliente de prueba', 'persona') RETURNING id`,
    [cuenta.id],
  );
  const clienteId = clientes.rows[0]?.['id'];
  assert.ok(clienteId);
  const membresias = await enEmpresa(
    cuenta.id,
    `INSERT INTO membresia(empresa_id, usuario_id, rol_id)
     SELECT $1, $2, id FROM rol WHERE empresa_id IS NULL AND clave='vendedor' RETURNING id`,
    [cuenta.id, integrante.usuario_id],
  );
  const membresiaId = membresias.rows[0]?.id;
  assert.ok(membresiaId);
  await enEmpresa(
    cuenta.id,
    `INSERT INTO suscripcion_ajuste(empresa_id, suscripcion_id, tipo, clave, valor)
     SELECT empresa_id, id, 'limite', 'usuarios', 8 FROM suscripcion WHERE empresa_id=$1`,
    [cuenta.id],
  );
  const ajena = await enEmpresa(
    integrante.id,
    'SELECT public.aplicar_cupo_gratis($1::uuid, clock_timestamp()) AS total',
    [cuenta.id],
  );
  assert.equal(ajena.rows[0]?.total, 0);

  const bajada = await cambiarPlan(cuenta.id, 'gratis', 'Regreso a Gratis', tokens.access_token);
  assert.equal(bajada.status, 200);
  const cuerpo = await bajada.json();
  assert.equal(cuerpo.plan_anterior, 'negocio');
  assert.equal(cuerpo.plan_nuevo, 'gratis');
  assert.ok(!cuerpo.capacidades.includes('inventario'));
  assert.equal(cuerpo.limites.usuarios, 1);
  const historial = await enEmpresa(
    cuenta.id,
    `SELECT p.clave FROM suscripcion s JOIN plan p ON p.id=s.plan_id
     WHERE s.empresa_id=$1 ORDER BY s.inicio_en, s.id`,
    [cuenta.id],
  );
  assert.deepEqual(
    historial.rows.map((fila) => fila.clave),
    ['negocio', 'gratis'],
  );
  const estado = await enEmpresa(cuenta.id, 'SELECT estado FROM membresia WHERE id=$1', [
    membresiaId,
  ]);
  assert.equal(estado.rows[0]?.estado, 'suspendida');

  const verificacion = await enEmpresa(
    cuenta.id,
    'SELECT eliminado_en FROM cliente WHERE id = $1',
    [clienteId],
  );
  assert.equal(verificacion.rows.length, 1);
  assert.equal(verificacion.rows[0]?.['eliminado_en'], null);
});

test('POST /admin/cambiar-plan responde 404 al operador si la empresa no existe', async () => {
  const { cuenta, tokens } = await iniciarSesion();
  autorizarOperador(cuenta.usuario_id);
  const res = await cambiarPlan(
    '0199ab00-0000-7000-8000-000000000099',
    'negocio',
    'Empresa inexistente',
    tokens.access_token,
  );

  assert.equal(res.status, 404);
  assert.equal((await res.json()).code, 'NO_ENCONTRADO');
});

test('POST /admin/cambiar-plan responde 400 al operador si los datos son inválidos', async () => {
  const { cuenta, tokens } = await iniciarSesion();
  autorizarOperador(cuenta.usuario_id);
  const res = await cambiarPlan(
    cuenta.id,
    'plan_invalido',
    'Plan que no existe en el catálogo',
    tokens.access_token,
  );

  assert.equal(res.status, 400);
  assert.equal((await res.json()).code, 'VALIDACION');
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

test('cambiarPlanCli concilia excedentes de un periodo vencido antes de subir un negocio inactivo', async () => {
  const { cuenta } = await iniciarSesion();
  const { cuenta: integrante } = await iniciarSesion();
  await cambiarPlanCli([cuenta.id, 'negocio', '--test'], cliente);
  const membresia = await enEmpresa(
    cuenta.id,
    `INSERT INTO membresia(empresa_id, usuario_id, rol_id)
     SELECT $1, $2, id FROM rol WHERE empresa_id IS NULL AND clave='vendedor' RETURNING id`,
    [cuenta.id, integrante.usuario_id],
  );
  const id = membresia.rows[0]?.id;
  assert.ok(id);
  await enEmpresa(
    cuenta.id,
    `UPDATE suscripcion SET inicio_en=now()-interval '30 days',
     periodo_actual_fin=now()-interval '1 day' WHERE empresa_id=$1`,
    [cuenta.id],
  );
  const subida = await cambiarPlanCli([cuenta.id, 'inicio', '--test'], cliente);
  assert.equal(subida.plan_nuevo, 'inicio');
  const estado = await enEmpresa(
    cuenta.id,
    'SELECT estado, eliminado_en FROM membresia WHERE id=$1',
    [id],
  );
  assert.deepEqual(estado.rows, [{ estado: 'suspendida', eliminado_en: null }]);
});

test('cambiarPlanCli guarda fin y gracia en un periodo nuevo y rechaza fechas pasadas', async () => {
  const { cuenta } = await iniciarSesion();
  const fin = new Date(Date.now() + 86_400_000).toISOString();
  const gracia = new Date(Date.now() + 172_800_000).toISOString();
  const plan = [cuenta.id, 'negocio', '--test'];
  await assert.rejects(
    cambiarPlanCli([...plan, '--fin=2000-01-01T00:00:00Z'], cliente),
    /posterior a ahora/,
  );
  assert.equal((await estadoPlan(cuenta.id))?.clave, 'gratis');
  const { stdout } = await promisify(execFile)(process.execPath, [
    fileURLToPath(new URL('./admin-cambiar-plan.mjs', import.meta.url)),
    ...plan,
    `--fin=${fin}`,
    `--gracia=${gracia}`,
  ]);
  assert.match(stdout, /gratis -> negocio/);
  const vigencia = await enEmpresa(
    cuenta.id,
    'SELECT periodo_actual_fin, gracia_hasta FROM suscripcion WHERE empresa_id=$1 AND periodo_actual_fin IS NOT NULL',
    [cuenta.id],
  );
  assert.deepEqual(vigencia.rows, [
    { periodo_actual_fin: new Date(fin), gracia_hasta: new Date(gracia) },
  ]);
});
