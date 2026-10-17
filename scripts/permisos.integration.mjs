import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PERMISOS, ROLES, authMeRespuestaSchema } from '../packages/shared/dist/index.js';
import {
  app,
  cliente,
  controladoresPrueba,
  cuentaVerificada,
  empresaDelCorreo,
  origen,
  post,
} from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';

const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
const { Controller, Get } = requireApi('@nestjs/common');
/** @type {typeof import('../apps/api/src/auth/permisos.guard.js')} */
const permisos = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/auth/permisos.guard.js')).href
);
/** @type {typeof import('../apps/api/src/auth/jwt-auth.guard.js')} */
const acceso = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/auth/jwt-auth.guard.js')).href
);
/** @type {typeof import('../apps/api/src/auth/autorizacion.service.js')} */
const moduloAutorizacion = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/auth/autorizacion.service.js')).href
);
/** @type {typeof import('../apps/api/src/common/tenant-context.js')} */
const moduloTenant = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/common/tenant-context.js')).href
);

const ajeno = '0199ab00-0000-7000-8000-000000000099';
const autorizacion = () => app.get(moduloAutorizacion.AutorizacionService);

// Endpoints de ejemplo: solo se agregan al módulo de pruebas, nunca a la aplicación.
class MatrizController {
  filtro() {
    return autorizacion().filtroPropiedad('clientes.ver', 'responsable_id');
  }

  async clientePropio() {
    const tenant = app.get(moduloTenant.TenantContext);
    await autorizacion().verificarPropiedad('clientes.ver', tenant.sesion.membresia_id);
    return autorizacion().proyectarCliente({
      id: ajeno,
      nombre: 'Cliente sintético',
      telefono: '+525555550123',
      saldo_cache: '125.50',
      correo: 'cliente@ejemplo.invalid',
      rfc: 'XAXX010101000',
      notas: 'Nota sintética',
    });
  }

  async clienteAjeno() {
    await autorizacion().verificarPropiedad('clientes.ver', ajeno);
    return { estado: 'ok' };
  }
  async clienteSinResponsable() {
    await autorizacion().verificarPropiedad('clientes.ver', null);
    return { estado: 'ok' };
  }
  async oportunidadAjena() {
    await autorizacion().verificarPropiedad('crm.oportunidades', ajeno);
    return { estado: 'ok' };
  }
}
Controller('prueba-permisos')(MatrizController);
acceso.Publico()(MatrizController);

/** @param {object} prototipo @param {string} nombre @param {MethodDecorator[]} decoradores */
function decorar(prototipo, nombre, decoradores) {
  const descriptor = Object.getOwnPropertyDescriptor(prototipo, nombre);
  assert.ok(descriptor);
  for (const decorador of decoradores) decorador(prototipo, nombre, descriptor);
}
for (const clave of PERMISOS) {
  Object.defineProperty(MatrizController.prototype, clave, {
    value() {
      return { estado: 'ok' };
    },
  });
  decorar(MatrizController.prototype, clave, [Get(`matriz/${clave}`), permisos.Permisos(clave)]);
}
for (const [metodo, ruta] of [
  ['filtro', 'filtro'],
  ['clientePropio', 'cliente-propio'],
  ['clienteAjeno', 'cliente-ajeno'],
  ['clienteSinResponsable', 'cliente-sin-responsable'],
]) {
  assert.ok(metodo && ruta);
  decorar(MatrizController.prototype, metodo, [Get(ruta), permisos.Permisos('clientes.ver')]);
}
decorar(MatrizController.prototype, 'oportunidadAjena', [
  Get('oportunidad-ajena'),
  permisos.Permisos('crm.oportunidades'),
]);

class CombinacionController {
  obtener() {
    return { estado: 'ok' };
  }
}
Controller('prueba-permisos-combinados')(CombinacionController);
permisos.Permisos('ventas.ver')(CombinacionController);
decorar(CombinacionController.prototype, 'obtener', [Get(), permisos.Permisos('datos.exportar')]);
controladoresPrueba.push(MatrizController, CombinacionController);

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

/** @param {typeof ROLES[number]} rol @param {'todos'|'propios'} alcance */
async function iniciar(rol = 'dueno', alcance = rol === 'vendedor' ? 'propios' : 'todos') {
  const datos = await cuentaVerificada();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  await enEmpresa(cuenta.id, async () => {
    await cliente.query(
      `UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave=$2),alcance_datos=$3 WHERE id=$1`,
      [cuenta.membresia_id, rol, alcance],
    );
  });
  const respuesta = await post(
    'login',
    { correo: datos.correo, password: datos.password },
    { 'X-Client': 'native' },
  );
  assert.equal(respuesta.status, 200);
  const tokens = await respuesta.json();
  return { cuenta, tokens };
}

/** @param {string} ruta @param {string} token @param {Record<string,string>} cabeceras */
function pedir(ruta, token = '', cabeceras = {}) {
  return fetch(`${origen.replace(/\/auth$/, '')}/${ruta}`, {
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...cabeceras },
  });
}

// Expectativas independientes de la semilla: matriz de AGENTS.md, con vendedor sin cobrar por omisión.
const permitidos = {
  dueno: [...PERMISOS],
  vendedor: [
    'clientes.ver',
    'clientes.editar',
    'crm.oportunidades',
    'crm.tareas',
    'ventas.ver',
    'ventas.cotizar',
    'ventas.emitir',
    'cobranza.ver',
    'inventario.ver',
    'panel.ver',
  ],
  caja_almacen: [
    'clientes.ver',
    'ventas.ver',
    'ventas.emitir',
    'cobranza.ver',
    'cobranza.cobrar',
    'inventario.ver',
    'inventario.mover',
  ],
  contador: [
    'clientes.ver',
    'datos.exportar',
    'ventas.ver',
    'cobranza.ver',
    'costos.ver',
    'inventario.ver',
    'panel.ver',
    'bitacora.ver',
  ],
};

for (const rol of ROLES) {
  test(`la matriz autoriza únicamente las acciones del rol ${rol}`, async () => {
    const { tokens } = await iniciar(rol);
    for (const clave of PERMISOS) {
      const respuesta = await pedir(`prueba-permisos/matriz/${clave}`, tokens.access_token);
      const permitido = permitidos[rol].some((valor) => valor === clave);
      assert.equal(respuesta.status, permitido ? 200 : 403, `${rol}: ${clave}`);
      assert.equal(respuesta.headers.get('x-ratelimit-usuario-limit'), '120');
      if (!permitido) assert.equal((await respuesta.json()).code, 'SIN_PERMISO');
    }
    const perfil = authMeRespuestaSchema.parse(
      await (await pedir('me', tokens.access_token)).json(),
    );
    assert.deepEqual(perfil.permisos.map((fila) => fila.clave).sort(), [...permitidos[rol]].sort());
  });
}

test('Permisos exige JWT aunque su controlador sea público', async () => {
  const respuesta = await pedir('prueba-permisos/matriz/clientes.ver');
  assert.equal(respuesta.status, 401);
});

test('el vendedor consulta sus clientes y no accede a responsables ajenos o sin asignación', async () => {
  const { tokens, cuenta } = await iniciar('vendedor');
  const filtro = await (
    await pedir(`prueba-permisos/filtro?responsable_id=${ajeno}`, tokens.access_token)
  ).json();
  assert.deepEqual(filtro, { responsable_id: cuenta.membresia_id });
  assert.equal((await pedir('prueba-permisos/cliente-propio', tokens.access_token)).status, 200);
  for (const ruta of ['cliente-ajeno', 'cliente-sin-responsable', 'oportunidad-ajena']) {
    const respuesta = await pedir(`prueba-permisos/${ruta}`, tokens.access_token);
    assert.equal(respuesta.status, 404);
    assert.equal((await respuesta.json()).code, 'NO_ENCONTRADO');
  }
});

test('ampliar clientes al vendedor no amplía CRM ni ventas y se refleja en /me sin renovar JWT', async () => {
  const { tokens, cuenta } = await iniciar('vendedor');
  await enEmpresa(cuenta.id, async () => {
    await cliente.query("UPDATE membresia SET alcance_datos='todos' WHERE id=$1", [
      cuenta.membresia_id,
    ]);
  });
  assert.deepEqual(await (await pedir('prueba-permisos/filtro', tokens.access_token)).json(), {});
  assert.equal((await pedir('prueba-permisos/cliente-ajeno', tokens.access_token)).status, 200);
  assert.equal((await pedir('prueba-permisos/oportunidad-ajena', tokens.access_token)).status, 404);
  const perfil = authMeRespuestaSchema.parse(await (await pedir('me', tokens.access_token)).json());
  assert.equal(perfil.permisos.find((fila) => fila.clave === 'clientes.ver')?.alcance, 'todos');
  assert.equal(perfil.permisos.find((fila) => fila.clave === 'ventas.ver')?.alcance, 'propios');
  assert.equal(
    perfil.permisos.find((fila) => fila.clave === 'crm.oportunidades')?.alcance,
    'propios',
  );
});

test('caja o almacén recibe únicamente nombre, teléfono y saldo con identificador del cliente', async () => {
  const { tokens } = await iniciar('caja_almacen');
  const respuesta = await pedir('prueba-permisos/cliente-propio', tokens.access_token);
  assert.equal(respuesta.status, 200);
  assert.deepEqual(await respuesta.json(), {
    id: ajeno,
    nombre: 'Cliente sintético',
    telefono: '+525555550123',
    saldo_cache: '125.50',
  });
  assert.equal(
    (await pedir('prueba-permisos/matriz/clientes.editar', tokens.access_token)).status,
    403,
  );
});

test('contador conserva consulta completa y no recibe permisos para emitir o cobrar', async () => {
  const { tokens } = await iniciar('contador');
  const cuerpo = await (await pedir('prueba-permisos/cliente-propio', tokens.access_token)).json();
  assert.equal(cuerpo.correo, 'cliente@ejemplo.invalid');
  assert.equal(cuerpo.rfc, 'XAXX010101000');
  assert.equal((await pedir('prueba-permisos/cliente-ajeno', tokens.access_token)).status, 200);
  for (const permiso of ['ventas.emitir', 'cobranza.cobrar'])
    assert.equal(
      (await pedir(`prueba-permisos/matriz/${permiso}`, tokens.access_token)).status,
      403,
    );
});

test('los permisos del controlador y del método se exigen juntos', async () => {
  for (const rol of ['dueno', 'vendedor', 'caja_almacen', 'contador']) {
    const { tokens } = await iniciar(/** @type {typeof ROLES[number]} */ (rol));
    assert.equal(
      (await pedir('prueba-permisos-combinados', tokens.access_token)).status,
      ['dueno', 'contador'].includes(rol) ? 200 : 403,
    );
  }
});

test('peticiones concurrentes de dos empresas conservan el filtro de su membresía verificada', async () => {
  const a = await iniciar('vendedor');
  const b = await iniciar('vendedor');
  const respuestas = await Promise.all(
    Array.from({ length: 6 }, (_, i) =>
      pedir('prueba-permisos/filtro', i % 2 ? a.tokens.access_token : b.tokens.access_token, {
        'X-Empresa-Id': i % 2 ? b.cuenta.id : a.cuenta.id,
      }),
    ),
  );
  for (let i = 0; i < respuestas.length; i++) {
    const respuesta = respuestas[i];
    assert.ok(respuesta);
    assert.equal(respuesta.status, 200);
    assert.deepEqual(await respuesta.json(), {
      responsable_id: i % 2 ? a.cuenta.membresia_id : b.cuenta.membresia_id,
    });
  }
});

test('una sesión revocada no alcanza el comprobador de permisos ni el controlador', async () => {
  const { tokens } = await iniciar();
  assert.equal(
    (await post('logout', { refresh_token: tokens.refresh_token }, { 'X-Client': 'native' }))
      .status,
    200,
  );
  assert.equal(
    (await pedir('prueba-permisos/matriz/clientes.ver', tokens.access_token)).status,
    401,
  );
});

test('habilitar y retirar el cobro del vendedor actualiza permisos y /me sin renovar JWT', async () => {
  const { cuenta, tokens } = await iniciar('vendedor');
  const ruta = 'prueba-permisos/matriz/cobranza.cobrar';
  assert.equal((await pedir(ruta, tokens.access_token, { 'X-Puede-Cobrar': 'true' })).status, 403);
  await enEmpresa(cuenta.id, async () => {
    await cliente.query('UPDATE membresia SET puede_cobrar=true WHERE id=$1', [
      cuenta.membresia_id,
    ]);
  });
  assert.equal((await pedir(ruta, tokens.access_token)).status, 200);
  const perfil = authMeRespuestaSchema.parse(await (await pedir('me', tokens.access_token)).json());
  assert.deepEqual(
    perfil.permisos.find((fila) => fila.clave === 'cobranza.cobrar'),
    { clave: 'cobranza.cobrar', alcance: 'propios' },
  );
  await enEmpresa(cuenta.id, async () => {
    await cliente.query('UPDATE membresia SET puede_cobrar=false WHERE id=$1', [
      cuenta.membresia_id,
    ]);
  });
  assert.equal((await pedir(ruta, tokens.access_token)).status, 403);
});

test('la opción de cobrar no concede escritura al contador', async () => {
  const { cuenta, tokens } = await iniciar('contador');
  await enEmpresa(cuenta.id, async () => {
    await cliente.query('UPDATE membresia SET puede_cobrar=true WHERE id=$1', [
      cuenta.membresia_id,
    ]);
  });
  assert.equal(
    (await pedir('prueba-permisos/matriz/cobranza.cobrar', tokens.access_token)).status,
    403,
  );
});

test('la misma persona puede cobrar en una empresa y tenerlo bloqueado en otra', async () => {
  const a = await iniciar('vendedor');
  const b = await iniciar('vendedor');
  let membresiaB = '';
  let sesionB = '';
  await enEmpresa(a.cuenta.id, async () => {
    await cliente.query('UPDATE membresia SET puede_cobrar=true WHERE id=$1', [
      a.cuenta.membresia_id,
    ]);
  });
  await enEmpresa(b.cuenta.id, async () => {
    const membresia = await cliente.query(
      `INSERT INTO membresia (empresa_id,usuario_id,rol_id,alcance_datos)
      VALUES ($1,$2,(SELECT id FROM rol WHERE empresa_id IS NULL AND clave='vendedor'),'propios') RETURNING id::text`,
      [b.cuenta.id, a.cuenta.usuario_id],
    );
    membresiaB = membresia.rows[0].id;
    const sesion = await cliente.query(
      `INSERT INTO sesion (usuario_id,empresa_id,refresh_hash,familia_id,expira_en)
      VALUES ($1,$2,replace(uuidv7()::text,'-','') || replace(uuidv7()::text,'-',''),uuidv7(),clock_timestamp()+interval '30 days') RETURNING id::text`,
      [a.cuenta.usuario_id, b.cuenta.id],
    );
    sesionB = sesion.rows[0].id;
  });
  /** @type {typeof import('../apps/api/src/auth/seguridad.js')} */
  const seguridad = await import(
    pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/auth/seguridad.js')).href
  );
  const tokenB = await app.get(seguridad.AccessTokenService).crear(
    {
      empresa_id: b.cuenta.id,
      usuario_id: a.cuenta.usuario_id,
      membresia_id: membresiaB,
      rol: 'vendedor',
    },
    sesionB,
  );
  const ruta = 'prueba-permisos/matriz/cobranza.cobrar';
  assert.equal((await pedir(ruta, a.tokens.access_token)).status, 200);
  assert.equal((await pedir(ruta, tokenB, { 'X-Empresa-Id': a.cuenta.id })).status, 403);
});
