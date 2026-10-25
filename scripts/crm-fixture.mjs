import assert from 'node:assert/strict';
import { cliente, cuentaVerificada, empresaDelCorreo, origen, post } from './auth-fixture.mjs';
import {
  authAccesoRespuestaSchema,
  oportunidadSchema,
  syncBootstrapRespuestaSchema,
  syncPullRespuestaSchema,
} from '../packages/shared/dist/index.js';
/** @template T @param {string} empresa @param {()=>Promise<T>} accion */
export async function enEmpresa(empresa, accion) {
  await cliente.query('BEGIN');
  try {
    await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [empresa]);
    const r = await accion();
    await cliente.query('COMMIT');
    return r;
  } catch (e) {
    await cliente.query('ROLLBACK');
    throw e;
  }
}
/** @param {'dueno'|'vendedor'|'contador'|'caja_almacen'} rol @param {string} plan */
export async function iniciar(rol = 'dueno', plan = 'inicio') {
  const datos = await cuentaVerificada();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  await enEmpresa(cuenta.id, async () => {
    await cliente.query(
      'UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave=$2) WHERE empresa_id=$1',
      [cuenta.id, plan],
    );
    await cliente.query(
      'UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave=$2),alcance_datos=$3 WHERE id=$1',
      [cuenta.membresia_id, rol, rol === 'vendedor' ? 'propios' : 'todos'],
    );
  });
  const r = await post(
    'login',
    { correo: datos.correo, password: datos.password },
    { 'X-Client': 'native' },
  );
  assert.equal(r.status, 200);
  return { cuenta, token: authAccesoRespuestaSchema.parse(await r.json()).access_token };
}
/** @param {'GET'|'POST'|'PATCH'|'DELETE'|'PUT'} metodo @param {string} ruta @param {string} token @param {unknown} cuerpo */
export function pedir(metodo, ruta, token = '', cuerpo = undefined) {
  return fetch(`${origen.replace(/\/auth$/, '')}/${ruta}`, {
    method: metodo,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(cuerpo === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }),
  });
}
/** @param {Response} r @param {number} status @param {string} code */
export async function error(r, status, code) {
  assert.equal(r.status, status);
  assert.equal((await r.json()).code, code);
}
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {boolean} propio */
export async function padre(p, propio = true) {
  return enEmpresa(p.cuenta.id, async () => {
    const r = await cliente.query(
      "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Cliente sintético CRM',$2) RETURNING id",
      [p.cuenta.id, propio ? p.cuenta.membresia_id : null],
    );
    return /** @type {string} */ (r.rows[0].id);
  });
}
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {string} c */
export async function oportunidad(p, c) {
  const etapas = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT id,tipo,nombre FROM pipeline_etapa WHERE empresa_id=$1 ORDER BY orden', [
      p.cuenta.id,
    ]),
  );
  const etapa = etapas.rows.find((e) => e.tipo === 'abierta');
  assert.ok(etapa);
  const r = await pedir('POST', 'oportunidades', p.token, {
    cliente_id: c,
    etapa_id: etapa.id,
    titulo: 'Venta sintética',
  });
  assert.equal(r.status, 201);
  return {
    fila: oportunidadSchema.parse(await r.json()),
    etapas: /** @type {{id:string,tipo:string,nombre:string}[]} */ (etapas.rows),
  };
}
/** @param {string} token @param {'bootstrap'|'pull'} tipo @param {string|null} cursor @param {number} limit */
export async function descargar(token, tipo = 'bootstrap', cursor = null, limit = 50) {
  /** @type {import('../packages/shared/dist/index.js').CambioSync[]} */ const cambios = [];
  /** @type {string[]} */ let entidades = [];
  for (let n = 0; n < 300; n++) {
    const r = await pedir(
      'GET',
      `sync/${tipo}?${new URLSearchParams({ limit: String(limit), ...(cursor ? { cursor } : {}) })}`,
      token,
    );
    assert.equal(r.status, 200);
    const raw = await r.json();
    const pagina =
      tipo === 'bootstrap'
        ? syncBootstrapRespuestaSchema.parse(raw)
        : syncPullRespuestaSchema.parse(raw);
    if (tipo === 'bootstrap') entidades = syncBootstrapRespuestaSchema.parse(raw).entidades;
    cambios.push(...pagina.cambios);
    if (!pagina.siguiente_cursor) {
      assert.ok(pagina.cursor);
      return { cambios, entidades, cursor: pagina.cursor };
    }
    cursor = pagina.siguiente_cursor;
  }
  throw new Error('La descarga no terminó.');
}
