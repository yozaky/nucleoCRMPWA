import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import {
  avisoNegocioRespuestaSchema,
  authAccesoRespuestaSchema,
} from '../packages/shared/dist/index.js';
import { post } from './auth-fixture.mjs';
import { pedir } from './crm-fixture.mjs';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
import { configuracionAvisoPrueba as configuracion } from './aviso-negocio-fixture.mjs';
/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} p */
async function publicar(p) {
  const correo = await cliente.query('SELECT correo FROM usuario WHERE id=$1', [
    p.cuenta.usuario_id,
  ]);
  const login = await post(
    'login',
    { correo: correo.rows[0].correo, password: 'Frase sintética segura 42' },
    { 'X-Client': 'native' },
  );
  assert.equal(login.status, 200);
  const token = authAccesoRespuestaSchema.parse(await login.json()).access_token;
  const g = await pedir('PUT', 'empresa/privacidad/aviso', token, { configuracion });
  assert.equal(g.status, 200);
  const borrador = avisoNegocioRespuestaSchema.parse(await g.json());
  const r = await pedir('POST', 'empresa/privacidad/aviso/publicar', token, {
    version: borrador.version,
  });
  assert.equal(r.status, 200);
  return { token, aviso: avisoNegocioRespuestaSchema.parse(await r.json()) };
}
test(
  'aviso público sin sesión, seis vistas, copia y retiro; editar no publica el borrador',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'gratis');
    /** @type {import('@playwright/test').BrowserContext|undefined} */ let visitante;
    try {
      const { token, aviso } = await publicar(p);
      await p.pagina.goto(p.base + '/ajustes/aviso-negocio');
      await p.pagina.getByRole('link', { name: 'Abrir aviso público', exact: true }).click();
      await expect(p.pagina).toHaveURL(p.base + '/privacidad/aviso/' + aviso.id);
      const navegador = p.contexto.browser();
      assert.ok(navegador);
      visitante = await navegador.newContext({
        viewport: { width: 375, height: 812 },
        colorScheme: 'light',
        reducedMotion: 'reduce',
        serviceWorkers: 'block',
      });
      await visitante.addInitScript(
        "Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async texto=>{globalThis.__avisoCopiado=texto;}}});",
      );
      const pagina = await visitante.newPage();
      /** @type {(string|null)[]} */
      const lecturas = [];
      pagina.on('request', (r) => {
        if (new URL(r.url()).pathname === '/api/v1/privacidad/aviso')
          lecturas.push(r.headers().authorization ?? null);
      });
      await pagina.goto(p.base + '/privacidad/aviso/' + aviso.id);
      const panel = pagina.locator('nu-aviso-publico');
      await expect(panel.locator('.responsable')).toHaveText(configuracion.responsable);
      assert.equal((await visitante.cookies(p.base + '/api/v1/auth')).length, 0);
      await expect(pagina.locator('nu-aviso-negocio')).toHaveCount(0);
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await pagina.setViewportSize({ width, height });
          await pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(
            pagina,
            'nu-aviso-publico',
            'T8.4c2',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
        }
      await panel.getByRole('button', { name: 'Copiar aviso integral', exact: true }).focus();
      await panel
        .getByRole('button', { name: 'Copiar aviso integral', exact: true })
        .press('Enter');
      await expect(panel.getByRole('status')).toHaveText('Texto del aviso copiado.');
      assert.equal(await pagina.evaluate('globalThis.__avisoCopiado'), aviso.publicacion?.integral);
      const e = await pedir('PUT', 'empresa/privacidad/aviso', token, {
        version: aviso.version,
        configuracion: { ...configuracion, responsable: 'Borrador privado nuevo' },
      });
      assert.equal(e.status, 200);
      const editado = avisoNegocioRespuestaSchema.parse(await e.json());
      await pagina.reload();
      await expect(panel.locator('.responsable')).toHaveText(configuracion.responsable);
      await expect(panel).not.toContainText('Borrador privado nuevo');
      assert.equal(
        (
          await pedir('POST', 'empresa/privacidad/aviso/retirar', token, {
            version: editado.version,
          })
        ).status,
        200,
      );
      await panel.getByRole('button', { name: 'Actualizar aviso', exact: true }).click();
      await expect(panel.getByRole('alert')).toContainText('no está publicado o fue retirado');
      await expect(panel.locator('.texto')).toHaveCount(0);
      await expect(panel.locator('.responsable')).toHaveCount(0);
      assert.ok(lecturas.length >= 3 && lecturas.every((h) => h === null));
    } finally {
      await visitante?.close();
      await p.cerrar();
    }
  },
);
function diferido() {
  let resolver = () => {};
  const promesa = new Promise((r) => (resolver = () => r(undefined)));
  return { promesa, resolver: () => resolver() };
}
test(
  'una respuesta anterior no aparece después de cambiar el enlace público',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'gratis'),
      recibida = diferido(),
      liberar = diferido(),
      terminada = diferido();
    try {
      const { aviso } = await publicar(p);
      let retenida = false;
      await p.contexto.route('**/api/v1/privacidad/aviso?*', async (ruta) => {
        if (new URL(ruta.request().url()).searchParams.get('aviso') === aviso.id && !retenida) {
          retenida = true;
          const respuesta = await ruta.fetch();
          recibida.resolver();
          await liberar.promesa;
          try {
            await ruta.fulfill({ response: respuesta });
          } finally {
            terminada.resolver();
          }
        } else await ruta.continue();
      });
      await p.pagina.goto(p.base + '/privacidad/aviso/' + aviso.id);
      await recibida.promesa;
      await p.pagina.evaluate((ruta) => {
        globalThis.history.pushState(null, '', ruta);
        globalThis.dispatchEvent(new globalThis.PopStateEvent('popstate'));
      }, '/privacidad/aviso/019a0000-0000-7000-8000-000000000099');
      const panel = p.pagina.locator('nu-aviso-publico');
      await expect(panel.getByRole('alert')).toContainText('no está publicado o fue retirado');
      liberar.resolver();
      await terminada.promesa;
      await p.pagina.waitForLoadState('networkidle');
      await expect(panel.locator('.responsable')).toHaveCount(0);
      await expect(panel.locator('.texto')).toHaveCount(0);
    } finally {
      liberar.resolver();
      await p.cerrar();
    }
  },
);
test(
  'enlace inválido no consulta datos y un aviso sin publicar no se abre',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'dark', 'dueno', 'gratis');
    try {
      let consultas = 0;
      p.pagina.on('request', (r) => {
        if (new URL(r.url()).pathname === '/api/v1/privacidad/aviso') consultas++;
      });
      await p.pagina.goto(p.base + '/privacidad/aviso/no-valido');
      const panel = p.pagina.locator('nu-aviso-publico');
      await expect(panel.getByRole('alert')).toContainText('enlace del aviso no es válido');
      assert.equal(consultas, 0);
      const id = await enEmpresa(p.cuenta.id, async () => {
        const r = await cliente.query(
          'INSERT INTO aviso_negocio(empresa_id,configuracion) VALUES($1,$2::jsonb) RETURNING id',
          [p.cuenta.id, JSON.stringify(configuracion)],
        );
        return /** @type {string} */ (r.rows[0].id);
      });
      await p.pagina.goto(p.base + '/privacidad/aviso/' + id);
      await expect(panel.getByRole('alert')).toContainText('no está publicado o fue retirado');
      await expect(panel.locator('.texto')).toHaveCount(0);
    } finally {
      await p.cerrar();
    }
  },
);
