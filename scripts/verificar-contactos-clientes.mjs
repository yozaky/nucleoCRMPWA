import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { crearApiAjustesPrueba } from './fixtures-ajustes.mjs';
import { clienteSintetico, cambioClienteSintetico } from './fixtures-cliente-simple.mjs';
import { servirAppPrueba } from './servidor-app-prueba.mjs';

const capturar = process.argv.includes('--capturas');
const capturas = fileURLToPath(new URL('../docs/capturas/T4.4c2a/', import.meta.url));
if (capturar) await mkdir(capturas, { recursive: true });
const api = await crearApiAjustesPrueba();
api.estado.edicionClientes = true;
const cliente = clienteSintetico();
api.estado.cambiosClientes = [cambioClienteSintetico(cliente)];
const servidor = await servirAppPrueba(api.origen);
const edge = path.join(
  process.env['PROGRAMFILES(X86)'] ?? '',
  'Microsoft/Edge/Application/msedge.exe',
);
const navegador = await chromium.launch({
  headless: true,
  ...(existsSync(edge) ? { channel: 'msedge' } : {}),
});
try {
  for (const colorScheme of /** @type {const} */ (['light', 'dark']))
    for (const [width, height] of [
      [375, 812],
      [768, 1024],
      [1280, 800],
    ]) {
      assert.ok(width && height);
      const contexto = await navegador.newContext({
        colorScheme,
        viewport: { width, height },
        reducedMotion: 'reduce',
        serviceWorkers: 'block',
      });
      const pagina = await contexto.newPage();
      /** @type {string[]} */ const errores = [];
      pagina.on('pageerror', (e) => errores.push(e.message));
      await pagina.goto(`${servidor.origen}/clientes/${cliente.id}`);
      const ficha = pagina.locator('nu-cliente-detalle').filter({ visible: true });
      await expect(ficha.getByRole('heading', { name: cliente.nombre, exact: true })).toBeVisible();
      await ficha.locator('ion-segment-button[value="contactos"]').click();
      const panel = ficha.locator('nu-contactos-cliente');
      await expect(
        panel.getByText('Aún no hay contactos guardados para este cliente.', { exact: true }),
      ).toBeVisible();
      await pagina.waitForLoadState('networkidle');
      await contexto.setOffline(true);
      await panel.getByRole('button', { name: 'Nuevo contacto', exact: true }).click();
      const formulario = panel.locator('nu-contacto-formulario');
      await formulario.getByRole('button', { name: 'Guardar contacto', exact: true }).click();
      await expect(
        formulario.getByText('Revisa los campos marcados antes de guardar.', { exact: true }),
      ).toBeVisible();
      const nombre = formulario.getByRole('textbox', { name: 'Nombre del contacto', exact: true });
      await nombre.fill('María López');
      await formulario
        .getByRole('textbox', { name: 'Puesto (opcional)', exact: true })
        .fill('Compras');
      await formulario
        .getByRole('textbox', { name: 'Correo del contacto (opcional)', exact: true })
        .fill('compras@ejemplo.invalid');
      await formulario
        .getByRole('textbox', { name: 'Teléfono del contacto (opcional)', exact: true })
        .fill('55 1234 5678');
      await formulario.getByRole('switch', { name: 'Contacto principal', exact: true }).click();
      await formulario.getByRole('button', { name: 'Guardar contacto', exact: true }).click();
      await expect(panel.getByRole('status')).toHaveText(
        'Contacto guardado en este dispositivo. Se enviará cuando haya conexión.',
      );
      await panel.getByRole('button', { name: 'Editar contacto María López', exact: true }).click();
      await expect(nombre).toHaveValue('María López');
      await nombre.fill('María López editada');
      await formulario.getByRole('button', { name: 'Guardar contacto', exact: true }).click();
      await expect(
        panel.getByText('María López editada', { exact: true }).filter({ visible: true }),
      ).toBeVisible();
      await panel.getByRole('button', { name: 'Nuevo contacto', exact: true }).click();
      await nombre.fill('Persona de respaldo');
      await formulario.getByRole('button', { name: 'Guardar contacto', exact: true }).click();
      await expect(
        panel.getByText('Persona de respaldo', { exact: true }).filter({ visible: true }),
      ).toBeVisible();
      await ficha
        .getByRole('link', { name: 'Volver a clientes', exact: true })
        .scrollIntoViewIfNeeded();
      if (capturar)
        await pagina.screenshot({
          path: path.join(capturas, `contactos-${width}-${colorScheme}.png`),
          animations: 'disabled',
        });
      const analisis = await new AxeBuilder({ page: pagina })
        .include('nu-cliente-detalle')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      assert.deepEqual(
        analisis.violations
          .filter((v) => v.impact === 'serious' || v.impact === 'critical')
          .map((v) => ({
            id: v.id,
            nodos: v.nodes.map((n) => ({ destino: n.target, detalle: n.failureSummary })),
          })),
        [],
      );
      const eliminar = panel.getByRole('button', {
        name: 'Eliminar contacto Persona de respaldo',
        exact: true,
      });
      await eliminar.click();
      await pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Seguir aquí', exact: true })
        .click();
      await expect(
        panel.getByText('Persona de respaldo', { exact: true }).filter({ visible: true }),
      ).toBeVisible();
      await eliminar.click();
      await pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Eliminar contacto', exact: true })
        .click();
      await expect(
        panel.getByText('Persona de respaldo', { exact: true }).filter({ visible: true }),
      ).toHaveCount(0);
      await panel.getByRole('button', { name: 'Nuevo contacto', exact: true }).click();
      await nombre.fill('Captura que se descarta');
      await ficha.locator('ion-segment-button[value="resumen"]').click();
      await pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Seguir aquí', exact: true })
        .click();
      await expect(nombre).toHaveValue('Captura que se descarta');
      await ficha.locator('ion-segment-button[value="resumen"]').click();
      await pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Descartar cambios', exact: true })
        .click();
      await expect(ficha.getByRole('heading', { name: 'Resumen', exact: true })).toBeVisible();
      assert.deepEqual(errores, []);
      await contexto.close();
    }
  api.estado.edicionClientes = false;
  const lectura = await navegador.newPage();
  await lectura.goto(`${servidor.origen}/clientes/${cliente.id}`);
  await lectura.locator('ion-segment-button[value="contactos"]').click();
  await expect(
    lectura
      .locator('nu-contactos-cliente')
      .getByText('Aún no hay contactos guardados para este cliente.', { exact: true }),
  ).toBeVisible();
  await expect(lectura.getByRole('button', { name: 'Nuevo contacto', exact: true })).toHaveCount(0);
  await lectura.close();
  console.log(
    'Contactos aprobados en seis vistas: alta, edición, baja confirmada y cambio de pestaña sin red, lectura sin escritura y axe sin fallas graves.',
  );
} finally {
  await navegador.close();
  await servidor.cerrar();
  await api.cerrar();
}
