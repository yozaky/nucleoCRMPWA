import assert from 'node:assert/strict';
import { app, cliente, cuentaVerificada, empresaDelCorreo, origen, post } from './auth-fixture.mjs';
import { authAccesoRespuestaSchema, etiquetaSchema } from '../packages/shared/dist/index.js';
export { app, cliente };

/** @template T @param {string} empresa @param {() => Promise<T>} accion @returns {Promise<T>} */
export async function enEmpresa(empresa, accion) {
  await cliente.query('BEGIN');
  try {
    await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [empresa]);
    const resultado = await accion();
    await cliente.query('COMMIT');
    return resultado;
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  }
}
/** @param {'dueno'|'vendedor'|'contador'|'caja_almacen'} rol @param {'todos'|'propios'} alcance */
export async function iniciar(rol = 'dueno', alcance = rol === 'vendedor' ? 'propios' : 'todos') {
  const datos = await cuentaVerificada();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  await enEmpresa(cuenta.id, async () => {
    if (rol === 'contador')
      await cliente.query(
        "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='negocio') WHERE empresa_id=$1",
        [cuenta.id],
      );
    await cliente.query(
      'UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave=$2),alcance_datos=$3 WHERE id=$1',
      [cuenta.membresia_id, rol, alcance],
    );
  });
  const respuesta = await post(
    'login',
    { correo: datos.correo, password: datos.password },
    { 'X-Client': 'native' },
  );
  assert.equal(respuesta.status, 200);
  return { cuenta, token: authAccesoRespuestaSchema.parse(await respuesta.json()).access_token };
}
/** @param {'GET'|'POST'|'PATCH'|'DELETE'} metodo @param {string} ruta @param {string} token @param {unknown} cuerpo @param {Record<string,string>} cabeceras */
export function pedir(metodo, ruta, token = '', cuerpo = undefined, cabeceras = {}) {
  return fetch(`${origen.replace(/\/auth$/, '')}/${ruta}`, {
    method: metodo,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(cuerpo === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...cabeceras,
    },
    ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }),
  });
}
/** @param {Response} respuesta @param {number} estado @param {string} codigo */
export async function error(respuesta, estado, codigo) {
  assert.equal(respuesta.status, estado);
  assert.equal((await respuesta.json()).code, codigo);
}
/** @param {Awaited<ReturnType<typeof iniciar>>} principal @param {Record<string,unknown>} datos */
export async function crearEtiqueta(principal, datos = {}) {
  const respuesta = await pedir('POST', 'etiquetas', principal.token, {
    nombre: 'Etiqueta sintética',
    ...datos,
  });
  assert.equal(respuesta.status, 201);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  return etiquetaSchema.parse(await respuesta.json());
}

/** @param {Awaited<ReturnType<typeof iniciar>>} principal @param {boolean} propio */
export async function crearCliente(principal, propio = true) {
  return enEmpresa(principal.cuenta.id, async () => {
    const fila = await cliente.query(
      "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Cliente sintético',$2) RETURNING id::text",
      [principal.cuenta.id, propio ? principal.cuenta.membresia_id : null],
    );
    return /** @type {string} */ (fila.rows[0].id);
  });
}
