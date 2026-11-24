import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';

for (const tema of /** @type {const} */ (['light', 'dark']))
  test(
    `guardado real: pendiente, envío retenido y confirmación única en ${tema}`,
    { timeout: 180000 },
    async () => {
      const p = await abrirCatalogo(375, 812, tema);
      /** @type {() => void} */ let soltar = () => {};
      const retenido = new Promise((resolver) => {
        soltar = () => resolver(undefined);
      });
      try {
        await p.pagina.goto(p.base + '/inicio');
        const inicio = p.pagina.locator('nu-inicio').filter({ visible: true });
        const estado = inicio.locator('.estado .insignia-estado');
        await expect(estado).toHaveText('Al día');
        const anunciante = p.pagina.locator('.cdk-live-announcer-element');
        await expect(anunciante).toHaveCount(1);
        await expect(anunciante).toBeEmpty();
        await inicio.getByRole('link', { name: 'Agregar cliente', exact: true }).click();
        const formulario = p.pagina.locator('nu-cliente-formulario').filter({ visible: true });
        await expect(
          formulario.getByRole('heading', { name: 'Nuevo cliente', exact: true }),
        ).toBeVisible();
        await p.pagina.waitForLoadState('networkidle');
        await p.contexto.setOffline(true);
        const nombre = 'Cliente sintético para guardado ' + tema;
        await formulario.getByRole('textbox', { name: 'Nombre', exact: true }).fill(nombre);
        await formulario.getByRole('button', { name: 'Guardar cliente', exact: true }).click();
        await expect(formulario.getByRole('status')).toContainText(
          'Cliente guardado en este dispositivo.',
        );
        await p.pagina
          .getByRole('navigation', { name: 'Navegación principal móvil' })
          .getByRole('link', { name: 'Inicio', exact: true })
          .click();
        await expect(estado).toHaveText('Pendiente de enviar');
        await expect(anunciante).toBeEmpty();
        const antes = await enEmpresa(p.cuenta.id, () =>
          cliente.query('SELECT count(*)::int n FROM cliente WHERE empresa_id=$1 AND nombre=$2', [
            p.cuenta.id,
            nombre,
          ]),
        );
        assert.equal(antes.rows[0].n, 0);
        // La residencia de tres segundos es parte del contrato del anuncio de éxito.
        await new Promise((resolver) => setTimeout(resolver, 3100));
        for (const fase of ['pendiente', 'enviando']) {
          if (fase === 'enviando') {
            await p.contexto.route('**/api/v1/sync/push', async (ruta) => {
              await retenido;
              await ruta.continue();
            });
            const envio = p.pagina.waitForRequest('**/api/v1/sync/push');
            await p.contexto.setOffline(false);
            const sincronizar = inicio.getByRole('button', {
              name: 'Sincronizar ahora',
              exact: true,
            });
            await expect(sincronizar).toBeEnabled();
            await sincronizar.click();
            await envio;
            await expect(estado).toHaveText('Enviando');
            await expect(anunciante).toBeEmpty();
          }
          for (const [width, height] of [
            [375, 812],
            [768, 1024],
            [1280, 800],
          ]) {
            assert.ok(width && height);
            await p.pagina.setViewportSize({ width, height });
            await revisarPago(p.pagina, 'nu-inicio', 'T-UX.7b2/flujo', `${fase}-${width}-${tema}`);
            await estado.scrollIntoViewIfNeeded();
            if (process.argv.includes('--capturas'))
              await p.pagina.screenshot({
                path: path.join(
                  RAIZ_REPOSITORIO,
                  'docs/capturas/T-UX.7b2/flujo',
                  `${fase}-${width}-${tema}.png`,
                ),
                animations: 'disabled',
              });
            assert.equal(await inicio.evaluate((el) => el.scrollWidth > el.clientWidth), false);
          }
        }
        soltar();
        await expect(estado).toHaveText('Al día', { timeout: 30000 });
        await expect(anunciante).toHaveText('Al día');
        const despues = await enEmpresa(p.cuenta.id, () =>
          cliente.query('SELECT count(*)::int n FROM cliente WHERE empresa_id=$1 AND nombre=$2', [
            p.cuenta.id,
            nombre,
          ]),
        );
        assert.equal(despues.rows[0].n, 1);
      } finally {
        soltar();
        await p.contexto.setOffline(false);
        await p.cerrar();
      }
    },
  );
