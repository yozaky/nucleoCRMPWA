import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { crearId, etiquetaSchema, cambioSyncSchema } from '../packages/shared/dist/index.js';
import { crearApiAjustesPrueba } from './fixtures-ajustes.mjs';
import { clienteSintetico, cambioClienteSintetico } from './fixtures-cliente-simple.mjs';
import { servirAppPrueba } from './servidor-app-prueba.mjs';
const capturar = process.argv.includes('--capturas');
const capturas = fileURLToPath(new URL('../docs/capturas/T4.4c2b/', import.meta.url));
if (capturar) await mkdir(capturas, { recursive: true });
const api = await crearApiAjustesPrueba();
api.estado.edicionClientes = true;
const cliente = clienteSintetico();
const etiqueta = etiquetaSchema.parse({
  id: crearId(),
  empresa_id: cliente.empresa_id,
  version: 1,
  creado_en: cliente.creado_en,
  actualizado_en: cliente.actualizado_en,
  creado_por: cliente.creado_por,
  actualizado_por: cliente.actualizado_por,
  eliminado_en: null,
  nombre: 'Preferente',
  color: null,
});
api.estado.cambiosClientes = [
  cambioClienteSintetico(cliente),
  cambioSyncSchema.parse({
    entidad: 'etiqueta',
    id: etiqueta.id,
    version: 1,
    accion: 'upsert',
    datos: etiqueta,
  }),
];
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
      const probarRenovacion = width === 375 && colorScheme === 'light';
      if (probarRenovacion) await pagina.clock.install();
      /** @type {string[]} */ const errores = [];
      pagina.on('pageerror', (e) => errores.push(e.message));
      await pagina.goto(`${servidor.origen}/clientes/${cliente.id}`);
      const ficha = pagina.locator('nu-cliente-detalle').filter({ visible: true });
      const panel = ficha.locator('nu-direcciones-etiquetas');
      await expect(
        panel.getByText('Aún no hay direcciones guardadas para este cliente.', { exact: true }),
      ).toBeVisible();
      await pagina.waitForLoadState('networkidle');
      await contexto.setOffline(true);
      await panel.getByRole('button', { name: 'Nueva dirección', exact: true }).click();
      const formulario = panel.locator('nu-direccion-formulario');
      const calle = formulario.getByRole('textbox', { name: 'Calle', exact: true });
      await calle.fill('Cedro');
      if (probarRenovacion) {
        await pagina.clock.fastForward(901_000);
        const renovacion = pagina.waitForResponse(
          (r) => new URL(r.url()).pathname === '/api/v1/me',
        );
        const descarga = pagina.waitForResponse(
          (r) => new URL(r.url()).pathname === '/api/v1/sync/pull',
        );
        await contexto.setOffline(false);
        await Promise.all([renovacion, descarga]);
        await expect(calle).toHaveValue('Cedro');
        await contexto.setOffline(true);
      }
      await formulario
        .getByRole('textbox', { name: 'Número exterior (opcional)', exact: true })
        .fill('12B');
      const cp = formulario.getByRole('textbox', { name: 'Código postal (opcional)', exact: true });
      await cp.fill('123');
      await cp.blur();
      await expect(
        formulario.getByText('Escribe cinco dígitos o deja el campo vacío.', { exact: true }),
      ).toBeVisible();
      await cp.fill('00123');
      await formulario.getByRole('button', { name: 'Guardar dirección', exact: true }).click();
      await expect(panel.getByRole('status')).toHaveText(
        'Dirección guardada en este dispositivo. Se enviará cuando haya conexión.',
      );
      await panel.getByRole('button', { name: 'Editar dirección Cedro', exact: true }).click();
      await expect(cp).toHaveValue('00123');
      await calle.fill('Cedro Norte');
      await formulario.getByRole('button', { name: 'Guardar dirección', exact: true }).click();
      await expect(
        panel.getByText('Cedro Norte, 12B, CP 00123', { exact: true }).filter({ visible: true }),
      ).toBeVisible();
      await panel.locator('ion-select').click();
      await pagina.getByRole('radio', { name: 'Preferente', exact: true }).click();
      await panel.getByRole('button', { name: 'Asignar etiqueta', exact: true }).click();
      await expect(panel.getByRole('heading', { name: 'Preferente', exact: true })).toBeVisible();
      const nueva = panel.getByRole('textbox', { name: 'Nueva etiqueta', exact: true });
      await nueva.fill('Mayoreo');
      await panel.getByRole('button', { name: 'Crear y asignar', exact: true }).click();
      await expect(panel.getByRole('heading', { name: 'Mayoreo', exact: true })).toBeVisible();
      if (probarRenovacion) {
        const buscar = panel.getByRole('searchbox', { name: 'Buscar etiquetas', exact: true });
        await buscar.pressSequentially('preferente', { delay: 250 });
        await expect(buscar).toHaveValue('preferente');
        await expect(panel.getByRole('heading', { name: 'Mayoreo', exact: true })).toHaveCount(0);
        await buscar.clear();
        await expect(panel.getByRole('heading', { name: 'Mayoreo', exact: true })).toBeVisible();
      }
      for (const seccion of ['Direcciones', 'Etiquetas']) {
        await panel
          .getByRole('heading', { name: seccion, exact: true })
          .evaluate((e) => e.scrollIntoView({ block: 'start' }));
        if (capturar)
          await pagina.screenshot({
            path: path.join(
              capturas,
              `${seccion.toLocaleLowerCase('es-MX')}-${width}-${colorScheme}.png`,
            ),
            animations: 'disabled',
          });
      }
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
      await panel.getByRole('button', { name: 'Quitar etiqueta Mayoreo', exact: true }).click();
      await pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Seguir aquí', exact: true })
        .click();
      await expect(panel.getByRole('heading', { name: 'Mayoreo', exact: true })).toBeVisible();
      await panel.getByRole('button', { name: 'Quitar etiqueta Mayoreo', exact: true }).click();
      await pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Quitar etiqueta', exact: true })
        .click();
      await expect(
        panel.getByRole('button', { name: 'Quitar etiqueta Mayoreo', exact: true }),
      ).toHaveCount(0);
      await panel
        .getByRole('button', { name: 'Eliminar dirección Cedro Norte', exact: true })
        .click();
      await pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Eliminar dirección', exact: true })
        .click();
      await expect(
        panel.getByText('Aún no hay direcciones guardadas para este cliente.', { exact: true }),
      ).toBeVisible();
      await panel.getByRole('button', { name: 'Nueva dirección', exact: true }).click();
      await calle.fill('Sin guardar');
      await ficha.locator('ion-segment-button[value="contactos"]').click();
      await pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Seguir aquí', exact: true })
        .click();
      await expect(calle).toHaveValue('Sin guardar');
      await ficha.locator('ion-segment-button[value="contactos"]').click();
      await pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Descartar cambios', exact: true })
        .click();
      await expect(
        ficha
          .locator('nu-contactos-cliente')
          .getByRole('heading', { name: 'Contactos', exact: true }),
      ).toBeVisible();
      assert.deepEqual(errores, []);
      await contexto.close();
    }
  api.estado.edicionClientes = false;
  const lectura = await navegador.newPage();
  await lectura.goto(`${servidor.origen}/clientes/${cliente.id}`);
  await expect(
    lectura
      .locator('nu-direcciones-etiquetas')
      .getByRole('heading', { name: 'Direcciones', exact: true }),
  ).toBeVisible();
  await expect(lectura.getByRole('button', { name: 'Nueva dirección', exact: true })).toHaveCount(
    0,
  );
  await expect(lectura.getByRole('textbox', { name: 'Nueva etiqueta', exact: true })).toHaveCount(
    0,
  );
  await lectura.close();
  console.log(
    'Direcciones y etiquetas aprobadas en seis vistas: CP con ceros, CRUD sin red, asignación/creación/quita, descartes, consulta y axe sin fallas graves.',
  );
} finally {
  await navegador.close();
  await servidor.cerrar();
  await api.cerrar();
}
