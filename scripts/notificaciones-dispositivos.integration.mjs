import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  crearId,
  dispositivoPublicoSchema,
  pushEstadoSchema,
} from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { iniciar, pedir, enEmpresa, error } from './crm-fixture.mjs';
const entrada = () => ({
  tipo: 'webpush',
  endpoint: 'https://fcm.googleapis.com/sintetico-' + crearId(),
  claves: { p256dh: 'B' + 'a'.repeat(86), auth: 'a'.repeat(22) },
});
test('registro propio enlaza sesión, reutiliza suscripción y retira sin publicar secretos', async () => {
  const p = await iniciar(),
    id = crearId();
  const r = await pedir('POST', 'dispositivos', p.token, { id, plataforma: 'web' });
  assert.equal(r.status, 201, await r.clone().text());
  assert.equal(dispositivoPublicoSchema.parse(await r.json()).id, id);
  const e = entrada();
  for (let i = 0; i < 2; i++) {
    const a = await pedir('POST', `dispositivos/${id}/push`, p.token, e);
    assert.equal(a.status, 201, await a.clone().text());
    assert.deepEqual(pushEstadoSchema.parse(await a.json()), { activa: true, tipo: 'webpush' });
  }
  await enEmpresa(p.cuenta.id, async () => {
    assert.equal(
      (
        await cliente.query('SELECT id FROM push_suscripcion WHERE dispositivo_id=$1 AND activa', [
          id,
        ])
      ).rowCount,
      1,
    );
    assert.ok(
      (
        await cliente.query('SELECT id FROM sesion WHERE usuario_id=$1 AND dispositivo_id=$2', [
          p.cuenta.usuario_id,
          id,
        ])
      ).rowCount,
    );
  });
  assert.equal((await pedir('DELETE', `dispositivos/${id}`, p.token)).status, 200);
  assert.deepEqual(
    pushEstadoSchema.parse(await (await pedir('GET', `dispositivos/${id}/push`, p.token)).json()),
    { activa: false, tipo: null },
  );
  assert.equal((await pedir('POST', `dispositivos/${id}/push`, p.token, e)).status, 201);
});
test('otra cuenta no registra, consulta, modifica o retira dispositivos ajenos', async () => {
  const a = await iniciar(),
    b = await iniciar(),
    id = crearId(),
    otro = crearId(),
    e = entrada();
  assert.equal(
    (await pedir('POST', 'dispositivos', a.token, { id, plataforma: 'web' })).status,
    201,
  );
  await error(
    await pedir('POST', 'dispositivos', b.token, { id, plataforma: 'web' }),
    404,
    'NO_ENCONTRADO',
  );
  for (const metodo of /** @type {const} */ (['GET', 'POST', 'DELETE']))
    await error(
      await pedir(
        metodo,
        `dispositivos/${id}${metodo === 'DELETE' ? '' : '/push'}`,
        b.token,
        metodo === 'POST' ? e : undefined,
      ),
      404,
      'NO_ENCONTRADO',
    );
  assert.equal((await pedir('POST', `dispositivos/${id}/push`, a.token, e)).status, 201);
  await pedir('POST', 'dispositivos', b.token, { id: otro, plataforma: 'web' });
  await error(await pedir('POST', `dispositivos/${otro}/push`, b.token, e), 409, 'ESTADO_INVALIDO');
  await error(
    await pedir('POST', `dispositivos/${id}/push`, a.token, {
      ...e,
      endpoint: 'https://127.0.0.1/privado',
    }),
    400,
    'VALIDACION',
  );
  await error(
    await pedir('POST', `dispositivos/${id}/push`, a.token, {
      tipo: 'fcm',
      token: 'sintetico'.repeat(4),
    }),
    400,
    'VALIDACION',
  );
});
