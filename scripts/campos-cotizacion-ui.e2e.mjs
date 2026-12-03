import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { expect } from '@playwright/test';
import { abrirCatalogo } from './ui-catalogo-prueba.mjs';
import { sembrar, nuevo, revisar } from './ui-cotizaciones-prueba.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';

for (const tema of /** @type {const} */ (['light', 'dark']))
  test(
    `cotización: ayuda, campos y confirmación de producto en ${tema}`,
    { timeout: 180000 },
    async () => {
      const p = await abrirCatalogo(375, 812, tema, 'dueno', 'inicio');
      try {
        await sembrar(p);
        const f = await nuevo(p);
        for (const [nombre, selector] of [
          ['Cliente', 'nu-selector-cliente input'],
          ['Vigencia hasta', 'ion-input[formControlName="vigencia_hasta"] input'],
          ['Condiciones', 'ion-textarea[formControlName="condiciones"] textarea'],
          ['Precio unitario', 'ion-input[formControlName="precio_unitario"] input'],
          ['Descuento (%)', 'ion-input[formControlName="descuento_pct"] input'],
          ['IVA', 'ion-select button'],
        ]) {
          assert.ok(nombre && selector);
          const entrada = f.locator(selector);
          const ayuda = f.getByRole('button', { name: 'Ayuda sobre ' + nombre, exact: true });
          await ayuda.click();
          await expect(ayuda).toHaveAttribute('aria-expanded', 'true');
          await expect(entrada).toHaveAccessibleDescription(/Ejemplo:/);
          await entrada.focus();
          await p.pagina.keyboard.press('Escape');
          await expect(ayuda).toBeFocused();
          await expect(ayuda).toHaveAttribute('aria-expanded', 'false');
        }
        await expect(
          f.getByRole('searchbox', { name: 'Cliente', exact: true }),
        ).toHaveAccessibleDescription(/Obligatorio/);
        const cantidad = f.getByRole('textbox', { name: 'Cantidad', exact: true });
        await cantidad.fill('0');
        await cantidad.blur();
        await expect(cantidad).toHaveAccessibleDescription(/cantidad mayor que cero/);
        await expect(cantidad).toHaveAccessibleDescription(/Obligatorio/);
        await cantidad.fill('1.500');

        for (const [width, height] of [
          [375, 812],
          [768, 1024],
          [1280, 800],
        ]) {
          assert.ok(width && height);
          await p.pagina.setViewportSize({ width, height });
          const cabecera = f.getByRole('button', { name: 'Ayuda sobre Condiciones', exact: true });
          await cabecera.click();
          await revisar(
            p.pagina,
            'nu-cotizacion-cabecera',
            `cabecera-${width}-${tema}`,
            'T-NEG.4a/ventas',
          );
          await cabecera.press('Escape');
          const descuento = f.getByRole('button', {
            name: 'Ayuda sobre Descuento (%)',
            exact: true,
          });
          await descuento.click();
          await revisar(
            p.pagina,
            'nu-cotizacion-partidas',
            `productos-${width}-${tema}`,
            'T-NEG.4a/ventas',
          );
          await f
            .locator('nu-cotizacion-partidas .ayuda-campo')
            .filter({ visible: true })
            .scrollIntoViewIfNeeded();
          if (process.argv.includes('--capturas'))
            await p.pagina.screenshot({
              path: path.join(
                RAIZ_REPOSITORIO,
                'docs/capturas/T-NEG.4a/ventas',
                `productos-${width}-${tema}.png`,
              ),
              animations: 'disabled',
            });
          await descuento.press('Escape');
        }
        await f.getByRole('button', { name: '+ Agregar producto', exact: true }).click();
        const productos = p.pagina
          .locator('ion-modal')
          .filter({ has: p.pagina.getByText('Elegir producto', { exact: true }) });
        await productos.locator('ion-item').filter({ hasText: 'Cuaderno sintético' }).click();
        await expect(productos).not.toBeVisible();
        const filas = f.locator('nu-cotizacion-partidas fieldset');
        await expect(filas).toHaveCount(2);
        const totales = await f.locator('nu-totales-cotizacion').innerText();
        for (const confirmar of [false, true]) {
          await f.getByRole('button', { name: 'Quitar producto 2', exact: true }).click();
          const dialogo = p.pagina.getByRole('alertdialog');
          await expect(dialogo).toBeVisible();
          await expect(
            dialogo.getByRole('heading', { name: 'Quitar producto', exact: true }),
          ).toBeVisible();
          await dialogo
            .getByRole('button', {
              name: confirmar ? 'Quitar producto' : 'Conservar producto',
              exact: true,
            })
            .click();
          await expect(dialogo).toHaveCount(0);
          await expect(filas).toHaveCount(confirmar ? 1 : 2);
          if (!confirmar)
            await expect(f.locator('nu-totales-cotizacion')).toHaveText(totales, {
              useInnerText: true,
            });
        }
        await expect(
          f.locator('nu-totales-cotizacion').getByText('$156.60', { exact: true }),
        ).toBeVisible();
        await f.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
        await expect(
          p.pagina.getByRole('heading', { name: 'COT-000001', exact: true }),
        ).toBeVisible({ timeout: 30000 });
      } finally {
        await p.cerrar();
      }
    },
  );
