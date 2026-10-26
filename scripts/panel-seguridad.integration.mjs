import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { app, cliente, origen } from './auth-fixture.mjs';
import { iniciar, padre, pedir, enEmpresa, error } from './crm-fixture.mjs';
import { panelResumenSchema } from '../packages/shared/dist/index.js';
import { conPanel, notaPanel, tareaPanel } from './panel-fixture.mjs';
/** @param {string} token */
async function leer(token) {
  const r = await pedir('GET', 'panel/resumen', token);
  assert.equal(r.status, 200, await r.clone().text());
  return panelResumenSchema.parse(await r.json());
}
test('la caché no mezcla empresas ni acepta identidad en query o cabeceras', async () => {
  const a = await iniciar('dueno', 'negocio'),
    ca = await padre(a),
    hoy = await conPanel(a, async (c) => c.calendario.fecha_corte);
  await notaPanel(a, ca, '999.99', hoy);
  await leer(a.token);
  const b = await iniciar('dueno', 'negocio'),
    cb = await padre(b);
  await notaPanel(b, cb, '1.01', hoy);
  const r = await fetch(
    origen.replace(/\/auth$/, '') +
      '/panel/resumen?empresa_id=' +
      a.cuenta.id +
      '&membresia_id=' +
      a.cuenta.membresia_id,
    {
      headers: {
        Authorization: 'Bearer ' + b.token,
        'X-Empresa-Id': a.cuenta.id,
        'X-Membresia-Id': a.cuenta.membresia_id,
      },
    },
  );
  assert.equal(r.status, 200);
  assert.equal(panelResumenSchema.parse(await r.json()).ventas?.mes_actual, '1.01');
  assert.equal((await leer(a.token)).ventas?.mes_actual, '999.99');
});
test('membresías del mismo negocio conservan alcances independientes y revalidan reasignación', async () => {
  const dueno = await iniciar('dueno', 'negocio'),
    persona = await iniciar('vendedor', 'negocio');
  const { membresia, sesion } = await enEmpresa(dueno.cuenta.id, async () => {
    const m = await cliente.query(
      "INSERT INTO membresia(empresa_id,usuario_id,rol_id,alcance_datos) VALUES($1,$2,(SELECT id FROM rol WHERE empresa_id IS NULL AND clave='vendedor'),'propios') RETURNING id",
      [dueno.cuenta.id, persona.cuenta.usuario_id],
    );
    const s = await cliente.query(
      "INSERT INTO sesion(usuario_id,empresa_id,refresh_hash,familia_id,expira_en) VALUES($1,$2,replace(uuidv7()::text,'-','')||replace(uuidv7()::text,'-',''),uuidv7(),clock_timestamp()+interval '30 days') RETURNING id",
      [persona.cuenta.usuario_id, dueno.cuenta.id],
    );
    return { membresia: String(m.rows[0].id), sesion: String(s.rows[0].id) };
  });
  const requireApi = createRequire(new URL('../apps/api/package.json', import.meta.url));
  /** @type {typeof import('../apps/api/src/auth/seguridad.js')} */
  const { AccessTokenService } = requireApi('./dist/auth/seguridad.js');
  const token = await app.get(AccessTokenService).crear(
    {
      empresa_id: dueno.cuenta.id,
      usuario_id: persona.cuenta.usuario_id,
      membresia_id: membresia,
      rol: 'vendedor',
    },
    sesion,
  );
  const cl = await padre(dueno),
    hoy = await conPanel(dueno, async (c) => c.calendario.fecha_corte);
  await enEmpresa(dueno.cuenta.id, () =>
    cliente.query('UPDATE cliente SET responsable_id=$3 WHERE empresa_id=$1 AND id=$2', [
      dueno.cuenta.id,
      cl,
      membresia,
    ]),
  );
  await notaPanel(dueno, cl, '2.02', hoy, membresia);
  await notaPanel(dueno, cl, '4.04', hoy);
  assert.equal((await leer(dueno.token)).ventas?.mes_actual, '6.06');
  assert.equal((await leer(token)).ventas?.mes_actual, '2.02');
  await enEmpresa(dueno.cuenta.id, () =>
    cliente.query('UPDATE cliente SET responsable_id=$3 WHERE empresa_id=$1 AND id=$2', [
      dueno.cuenta.id,
      cl,
      dueno.cuenta.membresia_id,
    ]),
  );
  assert.equal((await leer(token)).ventas?.mes_actual, '0.00');
  await enEmpresa(dueno.cuenta.id, () =>
    cliente.query("UPDATE membresia SET alcance_datos='todos' WHERE id=$1", [membresia]),
  );
  assert.equal((await leer(token)).ventas?.mes_actual, '2.02');
});
test('contador recibe finanzas y no recibe tareas CRM', async () => {
  const p = await iniciar('contador', 'negocio'),
    cl = await padre(p),
    hoy = await conPanel(p, async (c) => c.calendario.fecha_corte);
  await notaPanel(p, cl, '10.01', hoy);
  await tareaPanel(p, null, hoy);
  const d = await leer(p.token);
  assert.equal(d.ventas?.mes_actual, '10.01');
  assert.equal(d.tareas, null);
});
test('retirar capacidades impide reutilizar una copia anterior', async () => {
  const p = await iniciar('dueno', 'negocio');
  await leer(p.token);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor) SELECT empresa_id,id,'capacidad','inventario',0 FROM suscripcion WHERE empresa_id=$1",
      [p.cuenta.id],
    ),
  );
  assert.equal((await leer(p.token)).inventario, null);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor) SELECT empresa_id,id,'capacidad','panel',0 FROM suscripcion WHERE empresa_id=$1",
      [p.cuenta.id],
    ),
  );
  await error(await pedir('GET', 'panel/resumen', p.token), 403, 'CAPACIDAD_NO_DISPONIBLE');
});
test('vencida permite consulta, cancelada bloquea el panel y membresía suspendida invalida sesión', async () => {
  const p = await iniciar('dueno', 'negocio');
  await leer(p.token);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  await leer(p.token);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='cancelada' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  await error(await pedir('GET', 'panel/resumen', p.token), 403, 'SIN_PERMISO');
  const otra = await iniciar('dueno', 'negocio');
  await leer(otra.token);
  await enEmpresa(otra.cuenta.id, () =>
    cliente.query("UPDATE membresia SET estado='suspendida' WHERE id=$1", [
      otra.cuenta.membresia_id,
    ]),
  );
  await error(await pedir('GET', 'panel/resumen', otra.token), 401, 'NO_AUTENTICADO');
});
