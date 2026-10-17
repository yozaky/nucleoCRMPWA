import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  cliente,
  controladoresPrueba,
  cuentaVerificada,
  empresaDelCorreo,
  origen,
  post,
} from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';

const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
const { Controller, Get, Post } = requireApi('@nestjs/common');
/** @type {typeof import('../apps/api/src/auth/permisos.guard.js')} */
const { Permisos } = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/auth/permisos.guard.js')).href
);
/** @type {typeof import('../apps/api/src/planes/capacidad.guard.js')} */
const { RequiereCapacidad } = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/planes/capacidad.guard.js')).href
);
let escrituras = 0;
beforeEach(() => {
  escrituras = 0;
});

// Ejemplos cargados exclusivamente en las pruebas de integración.
class CapacidadesController {
  consulta() {
    return { estado: 'ok' };
  }
  inventario() {
    return { estado: 'ok' };
  }
  avanzado() {
    return { estado: 'ok' };
  }
  crear() {
    escrituras++;
    return { estado: 'ok' };
  }
  exportar() {
    return { estado: 'ok' };
  }
  mixto() {
    escrituras++;
    return { estado: 'ok' };
  }
}
Controller('prueba-capacidades')(CapacidadesController);
/** @param {object} prototipo @param {string} nombre @param {MethodDecorator[]} decoradores */
function decorar(prototipo, nombre, decoradores) {
  const descriptor = Object.getOwnPropertyDescriptor(prototipo, nombre);
  assert.ok(descriptor);
  for (const decorador of decoradores) decorador(prototipo, nombre, descriptor);
}
decorar(CapacidadesController.prototype, 'consulta', [
  Get('consulta'),
  Permisos('clientes.ver'),
  RequiereCapacidad('crm'),
]);
decorar(CapacidadesController.prototype, 'inventario', [
  Get('inventario'),
  Permisos('inventario.ver'),
  RequiereCapacidad('inventario'),
]);
decorar(CapacidadesController.prototype, 'avanzado', [
  Get('avanzado'),
  Permisos('crm.tareas'),
  RequiereCapacidad('crm', 'crm_avanzado'),
]);
decorar(CapacidadesController.prototype, 'crear', [
  Post('crear'),
  Permisos('clientes.editar'),
  RequiereCapacidad('crm'),
]);
decorar(CapacidadesController.prototype, 'exportar', [
  Post('exportar'),
  Permisos('datos.exportar'),
]);
decorar(CapacidadesController.prototype, 'mixto', [
  Post('mixto'),
  Permisos('datos.exportar', 'clientes.editar'),
]);
class CombinadasController {
  obtener() {
    return { estado: 'ok' };
  }
}
Controller('prueba-capacidades-combinadas')(CombinadasController);
RequiereCapacidad('ventas')(CombinadasController);
decorar(CombinadasController.prototype, 'obtener', [
  Get(),
  Permisos('ventas.ver'),
  RequiereCapacidad('inventario'),
]);
controladoresPrueba.push(CapacidadesController, CombinadasController);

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
  return { cuenta, tokens };
}
/** @param {string} empresa @param {() => Promise<void>} accion */
async function enEmpresa(empresa, accion) {
  await cliente.query('BEGIN');
  try {
    await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [empresa]);
    await accion();
    await cliente.query('COMMIT');
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  }
}
/** @param {string} empresa @param {string} plan */
async function cambiarPlan(empresa, plan) {
  await enEmpresa(empresa, async () => {
    await cliente.query(
      'UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave=$2) WHERE empresa_id=$1',
      [empresa, plan],
    );
  });
}
/** @param {string} ruta @param {string} token @param {string} metodo @param {Record<string,string>} cabeceras */
function pedir(ruta, token = '', metodo = 'GET', cabeceras = {}) {
  return fetch(`${origen.replace(/\/auth$/, '')}/${ruta}`, {
    method: metodo,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...cabeceras },
  });
}

test('Gratis permite CRM básico y rechaza inventario y CRM avanzado con código estable', async () => {
  const { tokens } = await iniciar();
  assert.equal((await pedir('prueba-capacidades/consulta', tokens.access_token)).status, 200);
  for (const ruta of ['inventario', 'avanzado']) {
    const respuesta = await pedir(`prueba-capacidades/${ruta}`, tokens.access_token);
    assert.equal(respuesta.status, 403);
    assert.equal((await respuesta.json()).code, 'CAPACIDAD_NO_DISPONIBLE');
  }
});

test('cambiar el plan activa módulos sin renovar el JWT y volver a Gratis los retira', async () => {
  const { cuenta, tokens } = await iniciar();
  await cambiarPlan(cuenta.id, 'negocio');
  assert.equal((await pedir('prueba-capacidades/inventario', tokens.access_token)).status, 200);
  assert.equal((await pedir('prueba-capacidades/avanzado', tokens.access_token)).status, 200);
  await cambiarPlan(cuenta.id, 'gratis');
  assert.equal((await pedir('prueba-capacidades/inventario', tokens.access_token)).status, 403);
});

test('los ajustes conceden o retiran módulos y las funciones no sustituyen al módulo requerido', async () => {
  const { cuenta, tokens } = await iniciar();
  await enEmpresa(cuenta.id, async () => {
    await cliente.query(
      `INSERT INTO suscripcion_ajuste (empresa_id,suscripcion_id,tipo,clave,valor)
      SELECT empresa_id,id,'capacidad','crm_avanzado',1 FROM suscripcion WHERE empresa_id=$1`,
      [cuenta.id],
    );
  });
  assert.equal((await pedir('prueba-capacidades/avanzado', tokens.access_token)).status, 200);
  await enEmpresa(cuenta.id, async () => {
    await cliente.query(
      `INSERT INTO suscripcion_ajuste (empresa_id,suscripcion_id,tipo,clave,valor)
      SELECT empresa_id,id,'capacidad','crm',0 FROM suscripcion WHERE empresa_id=$1`,
      [cuenta.id],
    );
  });
  assert.equal((await pedir('prueba-capacidades/avanzado', tokens.access_token)).status, 403);
});

test('las capacidades del controlador y del método se requieren juntas', async () => {
  const { cuenta, tokens } = await iniciar();
  await cambiarPlan(cuenta.id, 'inicio');
  assert.equal((await pedir('prueba-capacidades-combinadas', tokens.access_token)).status, 403);
  await cambiarPlan(cuenta.id, 'negocio');
  assert.equal((await pedir('prueba-capacidades-combinadas', tokens.access_token)).status, 200);
  await enEmpresa(cuenta.id, async () => {
    await cliente.query(
      `INSERT INTO suscripcion_ajuste (empresa_id,suscripcion_id,tipo,clave,valor)
    SELECT empresa_id,id,'capacidad','ventas',0 FROM suscripcion WHERE empresa_id=$1`,
      [cuenta.id],
    );
  });
  assert.equal((await pedir('prueba-capacidades-combinadas', tokens.access_token)).status, 403);
});

test('vencida permite lectura y exportación pero rechaza escrituras antes del controlador', async () => {
  const { cuenta, tokens } = await iniciar();
  await enEmpresa(cuenta.id, async () => {
    await cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [cuenta.id]);
  });
  assert.equal((await pedir('prueba-capacidades/consulta', tokens.access_token)).status, 200);
  assert.equal(
    (await pedir('prueba-capacidades/exportar', tokens.access_token, 'POST')).status,
    201,
  );
  const respuesta = await pedir('prueba-capacidades/crear', tokens.access_token, 'POST');
  assert.equal(respuesta.status, 403);
  assert.equal((await respuesta.json()).code, 'SIN_PERMISO');
  assert.equal(escrituras, 0);
});

test('cancelada conserva sesión/plan/exportación y rechaza la lectura y escritura de negocio', async () => {
  const { cuenta, tokens } = await iniciar();
  await enEmpresa(cuenta.id, async () => {
    await cliente.query("UPDATE suscripcion SET estado='cancelada' WHERE empresa_id=$1", [
      cuenta.id,
    ]);
  });
  for (const ruta of ['me', 'empresa/suscripcion'])
    assert.equal((await pedir(ruta, tokens.access_token)).status, 200);
  assert.equal(
    (await pedir('prueba-capacidades/exportar', tokens.access_token, 'POST')).status,
    201,
  );
  for (const [ruta, metodo] of [
    ['consulta', 'GET'],
    ['crear', 'POST'],
  ]) {
    assert.ok(ruta && metodo);
    assert.equal(
      (await pedir(`prueba-capacidades/${ruta}`, tokens.access_token, metodo)).status,
      403,
    );
  }
  assert.equal(escrituras, 0);
});

test('agregar exportación a una operación de escritura no evita la restricción de suscripción', async () => {
  const { cuenta, tokens } = await iniciar();
  for (const estado of ['vencida', 'cancelada']) {
    await enEmpresa(cuenta.id, async () => {
      await cliente.query('UPDATE suscripcion SET estado=$2 WHERE empresa_id=$1', [
        cuenta.id,
        estado,
      ]);
    });
    assert.equal(
      (await pedir('prueba-capacidades/mixto', tokens.access_token, 'POST')).status,
      403,
    );
  }
  assert.equal(escrituras, 0);
});

test('gracia vigente permite cambios y al vencer se bloquean sin trabajo diario', async () => {
  const { cuenta, tokens } = await iniciar();
  await enEmpresa(cuenta.id, async () => {
    await cliente.query(
      `UPDATE suscripcion SET estado='activa',inicio_en=clock_timestamp()-interval '2 days',
    periodo_actual_fin=clock_timestamp()-interval '1 day',gracia_hasta=clock_timestamp()+interval '1 day' WHERE empresa_id=$1`,
      [cuenta.id],
    );
  });
  assert.equal((await pedir('prueba-capacidades/crear', tokens.access_token, 'POST')).status, 201);
  await enEmpresa(cuenta.id, async () => {
    await cliente.query(
      "UPDATE suscripcion SET gracia_hasta=clock_timestamp()-interval '1 second' WHERE empresa_id=$1",
      [cuenta.id],
    );
  });
  assert.equal((await pedir('prueba-capacidades/crear', tokens.access_token, 'POST')).status, 403);
  assert.equal(escrituras, 1);
});

test('dos empresas concurrentes no comparten capacidades aunque se envíe una cabecera ajena', async () => {
  const a = await iniciar();
  const b = await iniciar();
  await cambiarPlan(a.cuenta.id, 'negocio');
  const respuestas = await Promise.all(
    Array.from({ length: 6 }, (_, i) =>
      pedir(
        'prueba-capacidades/inventario',
        i % 2 ? a.tokens.access_token : b.tokens.access_token,
        'GET',
        { 'X-Empresa-Id': i % 2 ? b.cuenta.id : a.cuenta.id },
      ),
    ),
  );
  for (let i = 0; i < respuestas.length; i++)
    assert.equal(respuestas[i]?.status, i % 2 ? 200 : 403);
});

test('una capacidad no evita comprobar los permisos del rol', async () => {
  const { cuenta, tokens } = await iniciar();
  await cambiarPlan(cuenta.id, 'negocio');
  await enEmpresa(cuenta.id, async () => {
    await cliente.query(
      "UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave='caja_almacen') WHERE id=$1",
      [cuenta.membresia_id],
    );
  });
  const nuevos = await (
    await post('refresh', { refresh_token: tokens.refresh_token }, { 'X-Client': 'native' })
  ).json();
  const respuesta = await pedir('prueba-capacidades/crear', nuevos.access_token, 'POST');
  assert.equal(respuesta.status, 403);
  assert.equal((await respuesta.json()).code, 'SIN_PERMISO');
  assert.equal(escrituras, 0);
});
