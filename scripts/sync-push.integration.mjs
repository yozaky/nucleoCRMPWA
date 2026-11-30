import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { crearId, clienteSchema, syncPushRespuestaSchema } from '../packages/shared/dist/index.js';
import {
  app,
  cliente,
  ConfigService,
  cuentaVerificada,
  empresaDelCorreo,
  origen,
  post,
} from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';

/** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
const { BitacoraService } = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/common/bitacora.service.js')).href
);
/** @type {typeof import('../apps/api/src/auth/seguridad.js')} */
const seguridad = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/auth/seguridad.js')).href
);
/** @type {typeof import('../apps/api/src/common/problem-details.filter.js')} */
const { ProblemException } = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/common/problem-details.filter.js')).href
);
/** @type {typeof import('../apps/api/src/planes/limites.service.js')} */
const { LimitesService } = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/planes/limites.service.js')).href
);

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
  return { tokens, cuenta, datos };
}

/** @param {string} empresa @param {() => Promise<void>} trabajo */
async function enEmpresa(empresa, trabajo) {
  await cliente.query('BEGIN');
  try {
    await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [empresa]);
    await trabajo();
    await cliente.query('COMMIT');
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  }
}

/** @param {'crear'|'actualizar'|'eliminar'} accion @param {import('../packages/shared/dist/index.js').OperacionPush['datos']} datos @param {string} id @param {number|null} base */
function operacion(
  accion = 'crear',
  datos = { tipo: 'persona', nombre: 'Cliente sintético', ciclo: 'prospecto' },
  id = crearId(),
  base = null,
) {
  return {
    op_id: crearId(),
    tipo: `cliente.${accion}`,
    entidad: 'cliente',
    entidad_id: id,
    base_version: base,
    datos,
    creada_en: '2026-01-01T00:00:00.000Z',
  };
}

/** @param {string} token @param {unknown} entrada @param {Record<string,string>} cabeceras */
function enviar(token, entrada, cabeceras = {}) {
  return fetch(`${origen.replace(/\/auth$/, '')}/sync/push`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-App-Version': '0.0.0',
      ...cabeceras,
    },
    body: JSON.stringify(entrada),
  });
}

/** @param {string} token @param {unknown[]} operaciones */
async function push(token, operaciones) {
  const respuesta = await enviar(token, { operaciones });
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  return syncPushRespuestaSchema.parse(await respuesta.json()).resultados;
}

/** @param {string} empresa @param {number} cantidad */
async function sembrar(empresa, cantidad) {
  await enEmpresa(empresa, async () => {
    await cliente.query(
      `INSERT INTO cliente(empresa_id,tipo,nombre)
      SELECT $1,'persona','Cliente sintético '||n FROM generate_series(1,$2::integer) n`,
      [empresa, cantidad],
    );
  });
}

/** @param {string} empresa @param {number|null} maximo */
async function ajustarCupo(empresa, maximo) {
  await enEmpresa(empresa, async () => {
    await cliente.query(
      `INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor)
      SELECT empresa_id,id,'limite','clientes',$2 FROM suscripcion WHERE empresa_id=$1`,
      [empresa, maximo],
    );
  });
}

/** @param {string} empresa */
async function contar(empresa) {
  let cuentas = { clientes: 0, operaciones: 0, auditorias: 0 };
  await enEmpresa(empresa, async () => {
    const filas = await cliente.query(
      `SELECT
      (SELECT count(*)::integer FROM cliente WHERE empresa_id=$1 AND eliminado_en IS NULL) clientes,
      (SELECT count(*)::integer FROM operacion_sync WHERE empresa_id=$1) operaciones,
      (SELECT count(*)::integer FROM bitacora_auditoria WHERE empresa_id=$1 AND entidad_tipo='cliente') auditorias`,
      [empresa],
    );
    cuentas = filas.rows[0];
  });
  return cuentas;
}

/** @param {Awaited<ReturnType<typeof iniciar>>} dueno @param {'vendedor'|'contador'|'caja_almacen'} rol */
async function invitar(dueno, rol = 'vendedor') {
  const otra = await iniciar();
  let membresia = '';
  let sesion = '';
  const opaco = seguridad.crearTokenOpaco();
  await enEmpresa(dueno.cuenta.id, async () => {
    const fila = await cliente.query(
      `INSERT INTO membresia(empresa_id,usuario_id,rol_id,alcance_datos)
      VALUES($1,$2,(SELECT id FROM rol WHERE empresa_id IS NULL AND clave=$3),$4) RETURNING id`,
      [dueno.cuenta.id, otra.cuenta.usuario_id, rol, rol === 'vendedor' ? 'propios' : 'todos'],
    );
    membresia = fila.rows[0].id;
    const nueva = await cliente.query(
      `INSERT INTO sesion(usuario_id,empresa_id,refresh_hash,familia_id,expira_en)
      VALUES($1,$2,$3,uuidv7(),clock_timestamp()+interval '30 days') RETURNING id`,
      [otra.cuenta.usuario_id, dueno.cuenta.id, opaco.hash],
    );
    sesion = nueva.rows[0].id;
  });
  const token = await app.get(seguridad.AccessTokenService).crear(
    {
      empresa_id: dueno.cuenta.id,
      usuario_id: otra.cuenta.usuario_id,
      membresia_id: membresia,
      rol,
    },
    sesion,
  );
  return { token, membresia };
}

test('push repetido conserva exactamente el resultado, sin duplicar cliente, cupo ni auditoría', async () => {
  const { cuenta, tokens } = await iniciar();
  const op = operacion('crear', {
    tipo: 'persona',
    nombre: '  Cliente sintético  ',
    ciclo: 'cliente',
    correo: 'SINTETICO@EXAMPLE.TEST',
    limite_credito: '1234.50',
  });
  const primera = await push(tokens.access_token, [op]);
  assert.equal(primera[0]?.estado, 'ok');
  if (primera[0]?.estado !== 'ok') return;
  const datos = clienteSchema.parse(primera[0].datos);
  assert.equal(datos.nombre, 'Cliente sintético');
  assert.equal(datos.correo, 'sintetico@example.test');
  assert.equal(datos.limite_credito, '1234.50');
  assert.equal(datos.creado_por, cuenta.membresia_id);
  assert.equal(datos.responsable_id, cuenta.membresia_id);
  assert.equal(datos.empresa_id, cuenta.id);
  assert.equal('versiones_campos' in primera[0].datos, false);
  const repetida = await push(tokens.access_token, [
    { ...op, datos: { ...op.datos, nombre: 'Otro nombre sintético' } },
  ]);
  assert.deepEqual(repetida, primera);
  assert.deepEqual(await contar(cuenta.id), { clientes: 1, operaciones: 1, auditorias: 1 });
});

test('dos peticiones concurrentes con la misma operación producen una sola escritura', async () => {
  const { cuenta, tokens } = await iniciar();
  const op = operacion();
  const [a, b] = await Promise.all([
    push(tokens.access_token, [op]),
    push(tokens.access_token, [op]),
  ]);
  assert.deepEqual(a, b);
  assert.equal(a[0]?.estado, 'ok');
  assert.deepEqual(await contar(cuenta.id), { clientes: 1, operaciones: 1, auditorias: 1 });
});

test('el lote conserva el orden y rechaza datos privilegiados o manejadores futuros sin perder las operaciones válidas', async () => {
  const { tokens, cuenta } = await iniciar();
  const operaciones = [
    operacion(),
    operacion('actualizar', { nombre: 'No existe' }, crearId(), 1),
    operacion('crear', {
      tipo: 'persona',
      nombre: 'Sintético',
      ciclo: 'cliente',
      empresa_id: crearId(),
    }),
    { ...operacion(), tipo: 'producto.crear', entidad: 'producto' },
    operacion(),
  ];
  const resultados = await push(tokens.access_token, operaciones);
  assert.deepEqual(
    resultados.map((r) => r.op_id),
    operaciones.map((o) => o.op_id),
  );
  assert.deepEqual(
    resultados.map((r) => r.estado),
    ['ok', 'rechazada', 'rechazada', 'rechazada', 'ok'],
  );
  assert.equal(resultados[1]?.estado === 'rechazada' && resultados[1].code, 'NO_ENCONTRADO');
  assert.equal(resultados[2]?.estado === 'rechazada' && resultados[2].code, 'VALIDACION');
  assert.equal(resultados[3]?.estado === 'rechazada' && resultados[3].code, 'ESTADO_INVALIDO');
  assert.deepEqual(await contar(cuenta.id), { clientes: 2, operaciones: 5, auditorias: 2 });
});

test('el conflicto conserva el campo del servidor y combina otro campo independiente, sin usar el reloj del dispositivo', async () => {
  const { tokens } = await iniciar();
  const alta = operacion();
  await push(tokens.access_token, [alta]);
  const cambio = await push(tokens.access_token, [
    operacion('actualizar', { nombre: 'Nombre del servidor' }, alta.entidad_id, 1),
  ]);
  assert.equal(cambio[0]?.estado, 'ok');
  assert.equal(cambio[0]?.version, 2);
  const atrasada = {
    ...operacion(
      'actualizar',
      { nombre: 'Nombre atrasado', telefono: '+525555555555' },
      alta.entidad_id,
      1,
    ),
    creada_en: '2099-01-01T00:00:00.000Z',
  };
  const resultado = await push(tokens.access_token, [atrasada]);
  assert.equal(resultado[0]?.estado, 'conflicto');
  if (resultado[0]?.estado !== 'conflicto') return;
  assert.equal(resultado[0].version, 3);
  assert.equal(resultado[0].datos.nombre, 'Nombre del servidor');
  assert.equal(resultado[0].datos.telefono, '+525555555555');
  assert.deepEqual(await push(tokens.access_token, [atrasada]), resultado);
  const igual = await push(tokens.access_token, [
    operacion('actualizar', { telefono: '+525555555555' }, alta.entidad_id, 1),
  ]);
  assert.equal(igual[0]?.estado, 'ok');
  assert.equal(igual[0]?.version, 3);
});

test('dos sesiones independientes con relojes opuestos conservan campos, conflictos y comprobantes al repetir', async () => {
  const { tokens: primero, cuenta, datos } = await iniciar();
  // Cada dispositivo abre su propia familia sintética; no se muestran tokens ni credenciales.
  const otra = await post(
    'login',
    { correo: datos.correo, password: datos.password },
    { 'X-Client': 'native' },
  );
  assert.equal(otra.status, 200);
  const segundo = await otra.json();
  assert.ok(
    primero.refresh_token !== segundo.refresh_token,
    'Las sesiones sintéticas deben ser independientes.',
  );
  const inicio = Date.now();
  const alta = operacion();
  await push(primero.access_token, [alta]);
  const adelantada = {
    ...operacion(
      'actualizar',
      { nombre: 'Nombre sintético del primer dispositivo' },
      alta.entidad_id,
      1,
    ),
    creada_en: '2099-01-01T00:00:00.000Z',
  };
  const atrasada = {
    ...operacion(
      'actualizar',
      {
        nombre: 'Nombre sintético del segundo dispositivo',
        razon_social: 'Razón social sintética independiente',
      },
      alta.entidad_id,
      1,
    ),
    creada_en: '2000-01-01T00:00:00.000Z',
  };
  const a = await push(primero.access_token, [adelantada]);
  const b = await push(segundo.access_token, [atrasada]);
  assert.equal(a[0]?.estado, 'ok');
  assert.equal(b[0]?.estado, 'conflicto');
  if (b[0]?.estado !== 'conflicto') return;
  assert.equal(b[0].datos.nombre, 'Nombre sintético del primer dispositivo');
  assert.equal(b[0].datos.razon_social, 'Razón social sintética independiente');
  assert.equal(b[0].version, 3);
  const actualizado = Date.parse(String(b[0].datos.actualizado_en));
  assert.ok(
    actualizado >= inicio - 1000 && actualizado <= Date.now() + 1000,
    'La fecha oficial debe provenir del servidor.',
  );
  const [repetidaA, repetidaB] = await Promise.all([
    push(primero.access_token, [adelantada]),
    push(segundo.access_token, [atrasada]),
  ]);
  assert.deepEqual(repetidaA, a);
  assert.deepEqual(repetidaB, b);
  assert.deepEqual(await contar(cuenta.id), { clientes: 1, operaciones: 3, auditorias: 3 });
});

test('la edición independiente incrementa versión y los decimales equivalentes no crean cambios', async () => {
  const { tokens, cuenta } = await iniciar();
  const alta = operacion('crear', {
    tipo: 'persona',
    nombre: 'Sintético',
    ciclo: 'cliente',
    limite_credito: '10.00',
  });
  await push(tokens.access_token, [alta]);
  await push(tokens.access_token, [
    operacion('actualizar', { nombre: 'Actualizado' }, alta.entidad_id, 1),
  ]);
  const fusion = await push(tokens.access_token, [
    operacion('actualizar', { acepta_contacto: false }, alta.entidad_id, 1),
  ]);
  assert.equal(fusion[0]?.estado, 'ok');
  assert.equal(fusion[0]?.version, 3);
  const igual = await push(tokens.access_token, [
    operacion('actualizar', { limite_credito: '10' }, alta.entidad_id, 1),
  ]);
  assert.equal(igual[0]?.estado, 'ok');
  assert.equal(igual[0]?.version, 3);
  assert.equal((await contar(cuenta.id)).auditorias, 3);
});

test('un borrado atrasado gana sobre una edición y una edición posterior no resucita el registro', async () => {
  const { tokens, cuenta } = await iniciar();
  const alta = operacion();
  await push(tokens.access_token, [alta]);
  await push(tokens.access_token, [
    operacion('actualizar', { nombre: 'Editado' }, alta.entidad_id, 1),
  ]);
  const baja = operacion('eliminar', {}, alta.entidad_id, 1);
  const resultado = await push(tokens.access_token, [baja]);
  assert.equal(resultado[0]?.estado, 'ok');
  assert.equal(resultado[0]?.version, 3);
  const editar = await push(tokens.access_token, [
    operacion('actualizar', { nombre: 'No resucita' }, alta.entidad_id, 2),
  ]);
  assert.equal(editar[0]?.estado, 'conflicto');
  assert.equal(editar[0]?.version, 3);
  if (editar[0]?.estado === 'conflicto') assert.ok(editar[0].datos.eliminado_en);
  assert.deepEqual(await push(tokens.access_token, [baja]), resultado);
  const segundaBaja = await push(tokens.access_token, [
    operacion('eliminar', {}, alta.entidad_id, 3),
  ]);
  assert.equal(segundaBaja[0]?.estado, 'ok');
  assert.equal(segundaBaja[0]?.version, 3);
  assert.deepEqual(await contar(cuenta.id), { clientes: 0, operaciones: 5, auditorias: 3 });
});

test('el cupo real rechaza al cliente 31 y conserva el rechazo aunque después aumente el límite', async () => {
  const { tokens, cuenta } = await iniciar();
  await sembrar(cuenta.id, 30);
  const op = operacion();
  const resultado = await push(tokens.access_token, [op]);
  assert.deepEqual(resultado[0], {
    op_id: op.op_id,
    entidad: 'cliente',
    entidad_id: op.entidad_id,
    estado: 'rechazada',
    code: 'LIMITE_DEL_PLAN',
    detail: 'El negocio alcanzó el límite de su plan. Revisa el uso o solicita un cambio de plan.',
    limite: 'clientes',
    usado: 30,
    maximo: 30,
  });
  await ajustarCupo(cuenta.id, 31);
  assert.deepEqual(await push(tokens.access_token, [op]), resultado);
  const reintento = { ...op, op_id: crearId(), reemplaza_op_id: op.op_id };
  const ajena = await iniciar();
  assert.equal((await enviar(ajena.tokens.access_token, { operaciones: [reintento] })).status, 409);
  assert.equal(
    (await enviar(tokens.access_token, { operaciones: [{ ...reintento, entidad_id: crearId() }] }))
      .status,
    409,
  );
  const aplicado = await push(tokens.access_token, [reintento]);
  assert.equal(aplicado[0]?.estado, 'ok');
  assert.deepEqual(await push(tokens.access_token, [reintento]), aplicado);
  assert.equal(
    (await enviar(tokens.access_token, { operaciones: [{ ...reintento, op_id: crearId() }] }))
      .status,
    409,
  );
  await enEmpresa(cuenta.id, async () => {
    const guardado = await cliente.query(
      'SELECT reemplaza_op_id FROM operacion_sync WHERE empresa_id=$1 AND op_id=$2',
      [cuenta.id, reintento.op_id],
    );
    assert.deepEqual(guardado.rows, [{ reemplaza_op_id: op.op_id }]);
  });
  assert.deepEqual(await contar(cuenta.id), { clientes: 31, operaciones: 2, auditorias: 1 });
});

test('dos peticiones disputan el último lugar sin exceder el plan', async () => {
  const { tokens, cuenta } = await iniciar();
  await sembrar(cuenta.id, 29);
  const resultados = await Promise.all([
    push(tokens.access_token, [operacion()]),
    push(tokens.access_token, [operacion()]),
  ]);
  assert.deepEqual(
    resultados
      .flat()
      .map((r) => r.estado)
      .sort(),
    ['ok', 'rechazada'],
  );
  const rechazo = resultados.flat().find((r) => r.estado === 'rechazada');
  assert.equal(rechazo?.code, 'LIMITE_DEL_PLAN');
  assert.deepEqual(await contar(cuenta.id), { clientes: 30, operaciones: 2, auditorias: 1 });
});

test('el UUID de otra empresa no expone datos y la cabecera empresa no cambia el contexto', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const alta = operacion();
  await push(a.tokens.access_token, [alta]);
  const op = operacion('actualizar', { nombre: 'Intento externo' }, alta.entidad_id, 1);
  const respuesta = await enviar(
    b.tokens.access_token,
    { operaciones: [op] },
    { 'X-Empresa-Id': a.cuenta.id },
  );
  const resultado = syncPushRespuestaSchema.parse(await respuesta.json()).resultados[0];
  assert.equal(resultado?.estado === 'rechazada' && resultado.code, 'NO_ENCONTRADO');
  assert.equal(resultado && 'datos' in resultado, false);
  const propia = await push(b.tokens.access_token, [{ ...alta, entidad_id: crearId() }]);
  assert.equal(propia[0]?.estado, 'ok');
  assert.deepEqual(await contar(a.cuenta.id), { clientes: 1, operaciones: 1, auditorias: 1 });
  assert.deepEqual(await contar(b.cuenta.id), { clientes: 1, operaciones: 2, auditorias: 1 });
});

test('un vendedor solo escribe sus clientes y un reintento no entrega datos tras reasignarlos', async () => {
  const dueno = await iniciar();
  const vendedor = await invitar(dueno);
  const ajeno = operacion();
  await push(dueno.tokens.access_token, [ajeno]);
  const denegada = await push(vendedor.token, [
    operacion('actualizar', { nombre: 'Sin acceso' }, ajeno.entidad_id, 1),
  ]);
  assert.equal(denegada[0]?.estado === 'rechazada' && denegada[0].code, 'NO_ENCONTRADO');
  const propia = operacion();
  assert.equal((await push(vendedor.token, [propia]))[0]?.estado, 'ok');
  const asignacion = await push(vendedor.token, [
    operacion('actualizar', { responsable_id: dueno.cuenta.membresia_id }, propia.entidad_id, 1),
  ]);
  assert.equal(asignacion[0]?.estado === 'rechazada' && asignacion[0].code, 'SIN_PERMISO');
  await push(dueno.tokens.access_token, [
    operacion('actualizar', { responsable_id: dueno.cuenta.membresia_id }, propia.entidad_id, 1),
  ]);
  const repetida = await enviar(vendedor.token, { operaciones: [propia] });
  assert.equal(repetida.status, 403);
  assert.equal((await repetida.json()).code, 'SIN_PERMISO');
  assert.equal((await contar(dueno.cuenta.id)).clientes, 2);
});

test('contador y caja no escriben clientes aunque el cliente local muestre un botón', async () => {
  const dueno = await iniciar();
  for (const rol of /** @type {const} */ (['contador', 'caja_almacen'])) {
    const invitado = await invitar(dueno, rol);
    const resultado = await push(invitado.token, [operacion()]);
    assert.equal(resultado[0]?.estado === 'rechazada' && resultado[0].code, 'SIN_PERMISO');
  }
  assert.deepEqual(await contar(dueno.cuenta.id), { clientes: 0, operaciones: 2, auditorias: 0 });
});

test('capacidad retirada y suscripción de solo lectura rechazan nuevas operaciones por separado', async () => {
  const { cuenta, tokens } = await iniciar();
  await enEmpresa(cuenta.id, async () => {
    await cliente.query(
      `INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor)
      SELECT empresa_id,id,'capacidad','crm',0 FROM suscripcion WHERE empresa_id=$1`,
      [cuenta.id],
    );
  });
  const sinCrm = await push(tokens.access_token, [operacion()]);
  assert.equal(sinCrm[0]?.estado === 'rechazada' && sinCrm[0].code, 'CAPACIDAD_NO_DISPONIBLE');
  await enEmpresa(cuenta.id, async () => {
    await cliente.query(
      "UPDATE suscripcion_ajuste SET activo=false WHERE empresa_id=$1 AND clave='crm'",
      [cuenta.id],
    );
    await cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [cuenta.id]);
  });
  const lectura = await push(tokens.access_token, [operacion()]);
  assert.equal(lectura[0]?.estado === 'rechazada' && lectura[0].code, 'SIN_PERMISO');
  assert.equal((await contar(cuenta.id)).clientes, 0);
});

test('una falla transitoria tras escribir revierte todo el lote y permite reintentar las mismas claves', async () => {
  const { tokens, cuenta } = await iniciar();
  const operaciones = [operacion(), operacion()];
  const servicio = app.get(BitacoraService);
  const registrar = servicio.registrar;
  let llamadas = 0;
  servicio.registrar = (...argumentos) => {
    if (++llamadas === 2) throw new Error('Falla sintética de auditoría.');
    return registrar.apply(servicio, argumentos);
  };
  try {
    const respuesta = await enviar(tokens.access_token, { operaciones });
    assert.equal(respuesta.status, 500);
    assert.equal((await respuesta.json()).code, 'ERROR_INTERNO');
    assert.deepEqual(await contar(cuenta.id), { clientes: 0, operaciones: 0, auditorias: 0 });
  } finally {
    servicio.registrar = registrar;
  }
  assert.deepEqual(
    (await push(tokens.access_token, operaciones)).map((r) => r.estado),
    ['ok', 'ok'],
  );
  assert.deepEqual(await contar(cuenta.id), { clientes: 2, operaciones: 2, auditorias: 2 });
});

test('validación del sobre, sesión revocada y versión antigua interrumpen sin guardar rechazos definitivos', async () => {
  const { tokens, cuenta } = await iniciar();
  const op = operacion();
  for (const entrada of [
    { operaciones: [op, op] },
    { operaciones: [op], empresa_id: cuenta.id },
    { operaciones: Array.from({ length: 51 }, () => operacion()) },
  ]) {
    assert.equal((await enviar(tokens.access_token, entrada)).status, 400);
  }
  const entorno = app.get(ConfigService);
  entorno.set('MIN_APP_VERSION', '1.0.0');
  assert.equal((await enviar(tokens.access_token, { operaciones: [op] })).status, 426);
  entorno.set('MIN_APP_VERSION', '0.0.0');
  await enEmpresa(cuenta.id, async () => {
    await cliente.query('UPDATE sesion SET revocada_en=clock_timestamp() WHERE empresa_id=$1', [
      cuenta.id,
    ]);
  });
  assert.equal((await enviar(tokens.access_token, { operaciones: [op] })).status, 401);
  assert.deepEqual(await contar(cuenta.id), { clientes: 0, operaciones: 0, auditorias: 0 });
});

test('un op_id no puede redirigirse a otra entidad y el lote se revierte completo', async () => {
  const { tokens, cuenta } = await iniciar();
  const op = operacion();
  await push(tokens.access_token, [op]);
  const respuesta = await enviar(tokens.access_token, {
    operaciones: [operacion(), { ...op, entidad_id: crearId() }],
  });
  assert.equal(respuesta.status, 409);
  assert.equal((await respuesta.json()).code, 'ESTADO_INVALIDO');
  assert.deepEqual(await contar(cuenta.id), { clientes: 1, operaciones: 1, auditorias: 1 });
});

test('un cliente bloqueado no devuelve una copia histórica en el reintento', async () => {
  const { tokens, cuenta } = await iniciar();
  const op = operacion();
  await push(tokens.access_token, [op]);
  await enEmpresa(cuenta.id, async () => {
    await cliente.query(
      'UPDATE cliente SET bloqueado_en=clock_timestamp() WHERE empresa_id=$1 AND id=$2',
      [cuenta.id, op.entidad_id],
    );
  });
  assert.equal((await enviar(tokens.access_token, { operaciones: [op] })).status, 403);
  const nueva = await push(tokens.access_token, [
    operacion('actualizar', { nombre: 'No permitido' }, op.entidad_id, 1),
  ]);
  assert.equal(nueva[0]?.estado === 'rechazada' && nueva[0].code, 'ESTADO_INVALIDO');
});

test('se procesan cincuenta operaciones válidas en orden con un cupo configurado en la base', async () => {
  const { tokens, cuenta } = await iniciar();
  await ajustarCupo(cuenta.id, 50);
  const operaciones = Array.from({ length: 50 }, () => operacion());
  const resultados = await push(tokens.access_token, operaciones);
  assert.ok(resultados.every((r) => r.estado === 'ok'));
  assert.deepEqual(
    resultados.map((r) => r.op_id),
    operaciones.map((op) => op.op_id),
  );
  assert.deepEqual(await contar(cuenta.id), { clientes: 50, operaciones: 50, auditorias: 50 });
});

test('versiones, campos internos, asignaciones y acciones inválidas no modifican al cliente', async () => {
  const { tokens, cuenta } = await iniciar();
  const alta = operacion();
  await push(tokens.access_token, [alta]);
  const operaciones = [
    operacion('crear', alta.datos, crearId(), 1),
    operacion('actualizar', { nombre: 'Sin versión' }, alta.entidad_id),
    operacion('actualizar', {}, alta.entidad_id, 1),
    operacion('actualizar', { saldo_cache: '100.00' }, alta.entidad_id, 1),
    operacion('actualizar', { version: 999 }, alta.entidad_id, 1),
    operacion('actualizar', { versiones_campos: { nombre: 999 } }, alta.entidad_id, 1),
    operacion('actualizar', { responsable_id: crearId() }, alta.entidad_id, 1),
    operacion('eliminar', { nombre: 'No admitido' }, alta.entidad_id, 1),
  ];
  const rechazadas = await push(tokens.access_token, operaciones);
  assert.ok(rechazadas.every((r) => r.estado === 'rechazada' && r.code === 'VALIDACION'));
  const futuras = await push(tokens.access_token, [
    operacion('actualizar', { nombre: 'Versión futura' }, alta.entidad_id, 100),
    { ...alta, op_id: crearId() },
  ]);
  assert.ok(futuras.every((r) => r.estado === 'conflicto' && r.version === 1));
  assert.deepEqual(await contar(cuenta.id), { clientes: 1, operaciones: 11, auditorias: 1 });
});

test('una clave de cliente usada fuera de la empresa se rechaza sin abortar las otras altas', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const alta = operacion();
  await push(a.tokens.access_token, [alta]);
  const resultados = await push(b.tokens.access_token, [
    { ...alta, op_id: crearId() },
    operacion(),
  ]);
  assert.equal(resultados[0]?.estado === 'rechazada' && resultados[0].code, 'NO_ENCONTRADO');
  assert.equal(resultados[1]?.estado, 'ok');
  assert.equal((await contar(b.cuenta.id)).clientes, 1);
});

test('el alcance ampliado del vendedor se consulta desde la membresía vigente', async () => {
  const dueno = await iniciar();
  const vendedor = await invitar(dueno);
  const alta = operacion();
  await push(dueno.tokens.access_token, [alta]);
  await enEmpresa(dueno.cuenta.id, async () => {
    await cliente.query(
      "UPDATE membresia SET alcance_datos='todos' WHERE empresa_id=$1 AND id=$2",
      [dueno.cuenta.id, vendedor.membresia],
    );
  });
  const resultado = await push(vendedor.token, [
    operacion('actualizar', { nombre: 'Edición permitida' }, alta.entidad_id, 1),
  ]);
  assert.equal(resultado[0]?.estado, 'ok');
});

test('el libro y la auditoría toman actor y dispositivo de la sesión comprobada', async () => {
  const { tokens, cuenta } = await iniciar();
  const dispositivo = crearId();
  await enEmpresa(cuenta.id, async () => {
    await cliente.query(
      "INSERT INTO dispositivo(id,usuario_id,plataforma,nombre) VALUES($1,$2,'web','Prueba sintética')",
      [dispositivo, cuenta.usuario_id],
    );
    await cliente.query('UPDATE sesion SET dispositivo_id=$2 WHERE empresa_id=$1', [
      cuenta.id,
      dispositivo,
    ]);
  });
  await push(tokens.access_token, [operacion()]);
  await enEmpresa(cuenta.id, async () => {
    for (const tabla of ['operacion_sync', 'bitacora_auditoria']) {
      const filas = await cliente.query(
        `SELECT creado_por,dispositivo_id FROM ${tabla} WHERE empresa_id=$1 ${tabla === 'bitacora_auditoria' ? "AND entidad_tipo='cliente'" : ''}`,
        [cuenta.id],
      );
      assert.deepEqual(filas.rows, [
        { creado_por: cuenta.membresia_id, dispositivo_id: dispositivo },
      ]);
    }
  });
});

test('un límite transitorio de peticiones no se transforma en rechazo definitivo', async () => {
  const { tokens, cuenta } = await iniciar();
  const op = operacion();
  const servicio = app.get(BitacoraService);
  const registrar = servicio.registrar;
  servicio.registrar = () => {
    throw new ProblemException(429, 'LIMITE_DE_PETICIONES', 'Espera antes de reintentar.');
  };
  try {
    const respuesta = await enviar(tokens.access_token, { operaciones: [op] });
    assert.equal(respuesta.status, 429);
    assert.deepEqual(await contar(cuenta.id), { clientes: 0, operaciones: 0, auditorias: 0 });
  } finally {
    servicio.registrar = registrar;
  }
  assert.equal((await push(tokens.access_token, [op]))[0]?.estado, 'ok');
});

test('se revalida la sesión después de esperar el bloqueo de la empresa', async () => {
  const { tokens, cuenta } = await iniciar();
  const servicio = app.get(LimitesService);
  const bloquear = servicio.bloquearEmpresa;
  let avisar = () => {};
  const llegada = new Promise((resolver) => {
    avisar = () => resolver(true);
  });
  servicio.bloquearEmpresa = () => {
    avisar();
    return bloquear.call(servicio);
  };
  let transaccion = true;
  let reloj;
  await cliente.query('BEGIN');
  await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [cuenta.id]);
  await cliente.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text,0))', [
    `nucleo:cupos:${cuenta.id}`,
  ]);
  const solicitud = enviar(tokens.access_token, { operaciones: [operacion()] });
  try {
    const limite = new Promise((resolver) => {
      reloj = setTimeout(() => resolver(false), 3000);
    });
    assert.equal(await Promise.race([llegada, limite]), true);
    await cliente.query('UPDATE sesion SET revocada_en=clock_timestamp() WHERE empresa_id=$1', [
      cuenta.id,
    ]);
    await cliente.query('COMMIT');
    transaccion = false;
    assert.equal((await solicitud).status, 401);
  } finally {
    clearTimeout(reloj);
    if (transaccion) await cliente.query('ROLLBACK');
    servicio.bloquearEmpresa = bloquear;
    await solicitud;
  }
  assert.deepEqual(await contar(cuenta.id), { clientes: 0, operaciones: 0, auditorias: 0 });
});
