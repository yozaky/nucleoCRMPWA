import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import {
  avisoNegocioConsultaSchema,
  avisoNegocioRespuestaSchema,
  publicacionAvisoNegocioSchema,
} from '../packages/shared/dist/index.js';
import { cliente, app } from './auth-fixture.mjs';
import { iniciar, pedir, error, enEmpresa } from './crm-fixture.mjs';
import { configuracionAvisoPrueba as configuracion } from './aviso-negocio-fixture.mjs';
const ruta = 'empresa/privacidad/aviso';
const paqueteApi = createRequire(new URL('../apps/api/package.json', import.meta.url));
const { SwaggerModule, DocumentBuilder } = paqueteApi('@nestjs/swagger');
/** @param {string} token */
async function guardar(token) {
  const r = await pedir('PUT', ruta, token, { configuracion });
  assert.equal(r.status, 200, await r.clone().text());
  return avisoNegocioRespuestaSchema.parse(await r.json());
}
test('guardar es privado; publicar conserva copia independiente, historia y retiro inmediato', async () => {
  const p = await iniciar('dueno', 'gratis');
  assert.deepEqual(
    avisoNegocioConsultaSchema.parse(await (await pedir('GET', ruta, p.token)).json()),
    { aviso: null },
  );
  const a = await guardar(p.token);
  assert.equal(a.publicacion, null);
  await error(await pedir('GET', `privacidad/aviso?aviso=${a.id}`), 404, 'NO_ENCONTRADO');
  const q = await pedir('POST', ruta + '/publicar', p.token, { version: a.version });
  assert.equal(q.status, 200, await q.clone().text());
  const publicado = avisoNegocioRespuestaSchema.parse(await q.json());
  assert.equal(publicado.version, 2);
  const publico = await pedir('GET', `privacidad/aviso?aviso=${a.id}`);
  assert.equal(publico.status, 200);
  assert.equal(publico.headers.get('cache-control'), 'no-store');
  const copia = publicacionAvisoNegocioSchema.parse(await publico.json());
  assert.ok(copia.integral.includes('BORRADOR'));
  assert.ok(!('empresa_id' in copia) && !('configuracion' in copia) && !('creado_por' in copia));
  const editado = await pedir('PUT', ruta, p.token, {
    version: 2,
    configuracion: { ...configuracion, responsable: 'Nombre privado aún sin publicar' },
  });
  assert.equal(editado.status, 200);
  const e = avisoNegocioRespuestaSchema.parse(await editado.json());
  assert.equal(e.publicacion?.responsable, configuracion.responsable);
  const copiaAnterior = await (await pedir('GET', `privacidad/aviso?aviso=${a.id}`)).json();
  assert.deepEqual(copiaAnterior, copia);
  await error(
    await pedir('POST', ruta + '/publicar', p.token, { version: 2 }),
    409,
    'VERSION_CONFLICT',
  );
  const nueva = await pedir('POST', ruta + '/publicar', p.token, { version: e.version });
  assert.equal(nueva.status, 200);
  const rep = avisoNegocioRespuestaSchema.parse(await nueva.json());
  assert.equal(rep.publicacion?.responsable, e.configuracion.responsable);
  assert.equal(rep.publicacion?.id, a.id);
  const retirado = await pedir('POST', ruta + '/retirar', p.token, { version: rep.version });
  assert.equal(retirado.status, 200);
  await error(await pedir('GET', `privacidad/aviso?aviso=${a.id}`), 404, 'NO_ENCONTRADO');
  await enEmpresa(p.cuenta.id, async () => {
    const h = await cliente.query(
      'SELECT tipo,contenido,vigente_hasta FROM aviso_privacidad_version WHERE empresa_id=$1',
      [p.cuenta.id],
    );
    assert.equal(h.rows.length, 4);
    assert.equal(h.rows.filter((f) => f.vigente_hasta !== null).length, 2);
    assert.ok(h.rows.every((f) => f.contenido.includes('BORRADOR')));
    const a = await cliente.query(
      "SELECT cambios FROM bitacora_auditoria WHERE entidad_tipo LIKE 'aviso_negocio%'",
    );
    assert.ok(a.rows.length >= 4);
    assert.ok(a.rows.every((f) => f.cambios === null));
  });
});
test('dos empresas no leen borradores ajenos; el localizador no admite escritura del rol app', async () => {
  const a = await iniciar(),
    b = await iniciar(),
    f = await guardar(a.token);
  assert.deepEqual(await (await pedir('GET', ruta, b.token)).json(), { aviso: null });
  await error(
    await pedir('PUT', ruta, b.token, { configuracion, empresa_id: a.cuenta.id }),
    400,
    'VALIDACION',
  );
  await enEmpresa(b.cuenta.id, async () => {
    assert.equal(
      (await cliente.query('SELECT id FROM aviso_negocio WHERE id=$1', [f.id])).rowCount,
      0,
    );
    await assert.rejects(
      cliente.query('INSERT INTO acceso_aviso_publico(aviso_id,empresa_id) VALUES($1,$2)', [
        f.id,
        a.cuenta.id,
      ]),
      (e) => /** @type {{code?:string}} */ (e).code === '42501',
    );
  });
  await error(
    await pedir('POST', ruta + '/publicar', b.token, { version: 1 }),
    409,
    'VERSION_CONFLICT',
  );
  await error(
    await pedir('GET', `privacidad/aviso?aviso=${f.id}&empresa_id=${a.cuenta.id}`),
    400,
    'VALIDACION',
  );
});
test('otros roles no administran; vencida consulta y rechaza cambios', async () => {
  for (const rol of /** @type {const} */ (['vendedor', 'caja_almacen', 'contador'])) {
    const p = await iniciar(rol, 'negocio');
    await error(await pedir('GET', ruta, p.token), 403, 'SIN_PERMISO');
    await error(await pedir('PUT', ruta, p.token, { configuracion }), 403, 'SIN_PERMISO');
    await error(
      await pedir('POST', ruta + '/publicar', p.token, { version: 1 }),
      403,
      'SIN_PERMISO',
    );
  }
  const p = await iniciar();
  await guardar(p.token);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  assert.equal((await pedir('GET', ruta, p.token)).status, 200);
  await error(await pedir('PUT', ruta, p.token, { version: 1, configuracion }), 403, 'SIN_PERMISO');
});
test('dos altas simultáneas conservan un solo borrador y el perdedor recibe conflicto', async () => {
  const p = await iniciar(),
    r = await Promise.all([
      pedir('PUT', ruta, p.token, { configuracion }),
      pedir('PUT', ruta, p.token, { configuracion }),
    ]);
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 409]);
  await enEmpresa(p.cuenta.id, async () =>
    assert.equal((await cliente.query('SELECT id FROM aviso_negocio')).rowCount, 1),
  );
});
test('un fallo de auditoría revierte publicación, localizador e historia', async () => {
  const p = await iniciar(),
    f = await guardar(p.token);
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
      (await pedir('POST', ruta + '/publicar', p.token, { version: f.version })).status,
      500,
    );
  } finally {
    b.registrar = original;
  }
  const actual = avisoNegocioConsultaSchema.parse(await (await pedir('GET', ruta, p.token)).json());
  assert.equal(actual.aviso?.version, 1);
  assert.equal(actual.aviso?.publicacion, null);
  await error(await pedir('GET', `privacidad/aviso?aviso=${f.id}`), 404, 'NO_ENCONTRADO');
  await enEmpresa(p.cuenta.id, async () =>
    assert.equal(
      (
        await cliente.query('SELECT id FROM aviso_privacidad_version WHERE empresa_id=$1', [
          p.cuenta.id,
        ])
      ).rowCount,
      0,
    ),
  );
});
test('OpenAPI publica la consulta pública y protege la administración del aviso', async () => {
  const d = SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build());
  assert.ok(d.paths['/api/v1/empresa/privacidad/aviso'].put.security.length);
  assert.ok(!d.paths['/api/v1/privacidad/aviso'].get.security?.length);
  await error(await pedir('GET', ruta), 401, 'NO_AUTENTICADO');
});
