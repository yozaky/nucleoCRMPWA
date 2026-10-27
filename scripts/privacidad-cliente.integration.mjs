import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { privacidadClienteRespuestaSchema } from '../packages/shared/dist/index.js';
import { cliente, app } from './auth-fixture.mjs';
import { iniciar, pedir, error, enEmpresa, padre } from './crm-fixture.mjs';
import { configuracionAvisoPrueba as configuracion } from './aviso-negocio-fixture.mjs';
import { preparar, generar } from './recordatorios-fixture.mjs';
const rutaAviso = 'empresa/privacidad/aviso';
/** @param {string} c */
const ruta = (c) => `clientes/${c}/privacidad`;
/** @param {Response} r */
async function ficha(r) {
  assert.equal(r.status, 200, await r.clone().text());
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  return privacidadClienteRespuestaSchema.parse(await r.json());
}
/** @param {Awaited<ReturnType<typeof iniciar>>} p */
async function publicar(p) {
  const r = await pedir('PUT', rutaAviso, p.token, { configuracion });
  assert.equal(r.status, 200);
  const a = await r.json();
  const s = await pedir('POST', rutaAviso + '/publicar', p.token, { version: a.version });
  assert.equal(s.status, 200);
  return s.json();
}
async function prepararFicha() {
  const p = await iniciar('dueno', 'gratis'),
    c = await padre(p);
  await publicar(p);
  return { p, c, f: await ficha(await pedir('GET', ruta(c), p.token)) };
}
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {string} c
 * @param {import('../packages/shared/dist/index.js').PrivacidadClienteRespuesta} f
 * @param {'principal'|'comunicaciones'|'marketing'} finalidad @param {boolean} otorgado */
async function decidir(p, c, f, finalidad, otorgado) {
  assert.ok(f.aviso_vigente);
  return ficha(
    await pedir('POST', ruta(c) + '/consentimientos', p.token, {
      cliente_version: f.cliente.version,
      aviso_version_id: f.aviso_vigente.id,
      finalidad,
      otorgado,
      medio: 'verbal',
    }),
  );
}

test('la entrega guarda evidencia independiente sin inferir consentimiento ni cambiar contacto', async () => {
  const { p, c, f } = await prepararFicha();
  assert.deepEqual(f.actuales, []);
  assert.equal(f.ultima_entrega, null);
  assert.ok(f.aviso_vigente);
  const d = await ficha(
    await pedir('POST', ruta(c) + '/entrega', p.token, {
      version: f.cliente.version,
      aviso_version_id: f.aviso_vigente.id,
      medio: 'formulario',
    }),
  );
  assert.equal(d.cliente.version, f.cliente.version + 1);
  assert.equal(d.cliente.acepta_contacto, f.cliente.acepta_contacto);
  assert.equal(d.ultima_entrega?.entregado_en, d.cliente.aviso_entregado_en);
  assert.deepEqual(d.actuales, []);
  await enEmpresa(p.cuenta.id, async () => {
    assert.equal((await cliente.query('SELECT id FROM entrega_aviso')).rowCount, 1);
    assert.equal(
      (await cliente.query('SELECT id FROM consentimiento WHERE cliente_id=$1', [c])).rowCount,
      0,
    );
    assert.ok(
      (
        await cliente.query('SELECT id FROM consentimiento WHERE usuario_id=$1', [
          p.cuenta.usuario_id,
        ])
      ).rowCount,
    );
    await assert.rejects(
      cliente.query('UPDATE entrega_aviso SET medio=medio'),
      (e) => /** @type {{code?:string}} */ (e).code === '42501',
    );
  });
});

test('decisiones separadas, retiro trazable y paginación; revocar una anterior no retira la posterior', async () => {
  const { p, c, f } = await prepararFicha();
  let d = await decidir(p, c, f, 'comunicaciones', true);
  const anterior = d.actuales[0];
  assert.ok(anterior);
  d = await decidir(p, c, d, 'comunicaciones', true);
  const vigente = d.actuales[0];
  assert.ok(vigente);
  d = await ficha(
    await pedir('POST', ruta(c) + `/consentimientos/${anterior.id}/revocar`, p.token, {
      cliente_version: d.cliente.version,
      version: anterior.version,
    }),
  );
  assert.equal(d.cliente.acepta_contacto, true);
  d = await ficha(
    await pedir('POST', ruta(c) + `/consentimientos/${vigente.id}/revocar`, p.token, {
      cliente_version: d.cliente.version,
      version: vigente.version,
    }),
  );
  assert.equal(d.cliente.acepta_contacto, false);
  assert.equal(d.actuales[0]?.otorgado, true);
  assert.ok(d.actuales[0]?.revocado_en);
  d = await decidir(p, c, d, 'marketing', true);
  assert.equal(d.cliente.acepta_contacto, false);
  d = await decidir(p, c, d, 'comunicaciones', false);
  assert.equal(d.cliente.acepta_contacto, false);
  const primera = await ficha(await pedir('GET', ruta(c) + '?limit=2', p.token));
  assert.equal(primera.historial.datos.length, 2);
  assert.ok(primera.historial.siguiente_cursor);
  const segunda = await ficha(
    await pedir('GET', ruta(c) + '?limit=2&cursor=' + primera.historial.siguiente_cursor, p.token),
  );
  assert.equal(segunda.historial.datos.length, 2);
  assert.equal(segunda.historial.siguiente_cursor, null);
  assert.equal(
    new Set([...primera.historial.datos, ...segunda.historial.datos].map((f) => f.id)).size,
    4,
  );
});

test('controla ambas versiones y rechaza cambios con aviso retirado o cliente bloqueado', async () => {
  const { p, c, f } = await prepararFicha();
  const d = await decidir(p, c, f, 'principal', true),
    decision = d.actuales[0];
  assert.ok(decision);
  await error(
    await pedir('POST', ruta(c) + '/oposicion', p.token, { version: f.cliente.version }),
    409,
    'VERSION_CONFLICT',
  );
  await error(
    await pedir('POST', ruta(c) + `/consentimientos/${decision.id}/revocar`, p.token, {
      cliente_version: d.cliente.version,
      version: decision.version + 1,
    }),
    409,
    'VERSION_CONFLICT',
  );
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE cliente SET bloqueado_en=now() WHERE id=$1', [c]),
  );
  let actual = await ficha(await pedir('GET', ruta(c), p.token));
  await error(
    await pedir('POST', ruta(c) + '/entrega', p.token, {
      version: actual.cliente.version,
      aviso_version_id: actual.aviso_vigente?.id,
      medio: 'verbal',
    }),
    409,
    'ESTADO_INVALIDO',
  );
  actual = await ficha(
    await pedir('POST', ruta(c) + `/consentimientos/${decision.id}/revocar`, p.token, {
      cliente_version: actual.cliente.version,
      version: decision.version,
    }),
  );
  assert.ok(actual.actuales[0]?.revocado_en);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE cliente SET bloqueado_en=NULL WHERE id=$1', [c]),
  );
  actual = await ficha(await pedir('GET', ruta(c), p.token));
  const a = await (await pedir('GET', rutaAviso, p.token)).json();
  assert.equal(
    (await pedir('POST', rutaAviso + '/retirar', p.token, { version: a.aviso.version })).status,
    200,
  );
  await error(
    await pedir('POST', ruta(c) + '/consentimientos', p.token, {
      cliente_version: actual.cliente.version,
      aviso_version_id: actual.aviso_vigente?.id,
      medio: 'verbal',
      finalidad: 'comunicaciones',
      otorgado: true,
    }),
    409,
    'VERSION_CONFLICT',
  );
});

test('aislamiento RLS y FK compuestas impiden cliente, aviso o titular ajeno; contrato estricto', async () => {
  const { p, c, f } = await prepararFicha(),
    b = await iniciar(),
    otro = await padre(b);
  await error(await pedir('GET', ruta(c), b.token), 404, 'NO_ENCONTRADO');
  await error(
    await pedir('POST', ruta(c) + '/oposicion', p.token, {
      version: f.cliente.version,
      empresa_id: b.cuenta.id,
    }),
    400,
    'VALIDACION',
  );
  assert.ok(f.aviso_vigente);
  await enEmpresa(b.cuenta.id, async () => {
    assert.equal(
      (await cliente.query('SELECT id FROM entrega_aviso WHERE cliente_id=$1', [c])).rowCount,
      0,
    );
    assert.equal(
      (await cliente.query('SELECT id FROM consentimiento WHERE cliente_id=$1', [c])).rowCount,
      0,
    );
  });
  for (const [clienteId, usuarioId, aviso] of [
    [otro, null, f.aviso_vigente.id],
    [c, p.cuenta.usuario_id, f.aviso_vigente.id],
  ]) {
    await assert.rejects(
      enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "INSERT INTO consentimiento(empresa_id,cliente_id,usuario_id,finalidad,otorgado,aviso_version_id,medio) VALUES($1,$2,$3,'principal',true,$4,'verbal')",
          [p.cuenta.id, clienteId, usuarioId, aviso],
        ),
      ),
      (e) => ['23503', '23514'].includes(/** @type {{code:string}} */ (e).code),
    );
  }
  const global = await cliente.query(
    'SELECT id FROM aviso_privacidad_version WHERE empresa_id IS NULL LIMIT 1',
  );
  assert.ok(global.rows[0]);
  await assert.rejects(
    enEmpresa(p.cuenta.id, () =>
      cliente.query(
        "INSERT INTO consentimiento(empresa_id,cliente_id,finalidad,otorgado,aviso_version_id,medio) VALUES($1,$2,'principal',true,$3,'verbal')",
        [p.cuenta.id, c, global.rows[0].id],
      ),
    ),
    (e) => /** @type {{code:string}} */ (e).code === '23503',
  );
});

test('solo dueño administra, Gratis permite y vencida conserva consulta sin escritura', async () => {
  for (const rol of /** @type {const} */ (['vendedor', 'caja_almacen', 'contador'])) {
    const p = await iniciar(rol, 'negocio'),
      c = await padre(p);
    await error(await pedir('GET', ruta(c), p.token), 403, 'SIN_PERMISO');
    await error(
      await pedir('POST', ruta(c) + '/oposicion', p.token, { version: 1 }),
      403,
      'SIN_PERMISO',
    );
  }
  const { p, c } = await prepararFicha();
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  const f = await ficha(await pedir('GET', ruta(c), p.token));
  await error(
    await pedir('POST', ruta(c) + '/oposicion', p.token, { version: f.cliente.version }),
    403,
    'SIN_PERMISO',
  );
});

test('la oposición evita recordatorios y solo una decisión explícita de comunicaciones reactiva contacto', async () => {
  const { p, c } = await preparar();
  let f = await ficha(await pedir('GET', ruta(c), p.token));
  f = await ficha(
    await pedir('POST', ruta(c) + '/oposicion', p.token, { version: f.cliente.version }),
  );
  assert.equal(f.cliente.acepta_contacto, false);
  assert.equal((await generar(p)).creadas, 0);
  await publicar(p);
  f = await ficha(await pedir('GET', ruta(c), p.token));
  f = await decidir(p, c, f, 'marketing', true);
  assert.equal(f.cliente.acepta_contacto, false);
  assert.equal((await generar(p)).creadas, 0);
  f = await decidir(p, c, f, 'comunicaciones', true);
  assert.equal(f.cliente.acepta_contacto, true);
  assert.equal((await generar(p)).creadas, 1);
});

test('un fallo de auditoría revierte entrega, versión y decisiones de contacto', async () => {
  const { p, c, f } = await prepararFicha();
  const req = createRequire(import.meta.url);
  /** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
  const { BitacoraService } = req('../apps/api/dist/common/bitacora.service.js');
  const b = app.get(BitacoraService),
    original = b.registrar;
  b.registrar = () => {
    throw Error('Fallo sintético de auditoría');
  };
  try {
    assert.equal(
      (
        await pedir('POST', ruta(c) + '/entrega', p.token, {
          version: f.cliente.version,
          aviso_version_id: f.aviso_vigente?.id,
          medio: 'verbal',
        })
      ).status,
      500,
    );
    assert.equal(
      (await pedir('POST', ruta(c) + '/oposicion', p.token, { version: f.cliente.version })).status,
      500,
    );
  } finally {
    b.registrar = original;
  }
  const actual = await ficha(await pedir('GET', ruta(c), p.token));
  assert.deepEqual(actual, f);
});

test('OpenAPI describe las cinco operaciones privadas y no acepta consultas sin sesión', async () => {
  const req = createRequire(new URL('../apps/api/package.json', import.meta.url));
  const { SwaggerModule, DocumentBuilder } = req('@nestjs/swagger');
  const d = SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build());
  for (const [sufijo, verbo] of /** @type {const} */ ([
    ['', 'get'],
    ['/entrega', 'post'],
    ['/consentimientos', 'post'],
    ['/consentimientos/{consentimiento_id}/revocar', 'post'],
    ['/oposicion', 'post'],
  ]))
    assert.ok(d.paths['/api/v1/clientes/{id}/privacidad' + sufijo][verbo].security.length);
  await error(
    await pedir('GET', ruta('019c0e63-0000-7000-8000-000000000001')),
    401,
    'NO_AUTENTICADO',
  );
});
