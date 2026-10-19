import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { crearApiAjustesPrueba } from './fixtures-ajustes.mjs';
import { servirAppPrueba } from './servidor-app-prueba.mjs';

const capturar = process.argv.includes('--capturas');
const capturas = fileURLToPath(new URL('../docs/capturas/T4.4b/', import.meta.url));
if (capturar) await mkdir(capturas, { recursive: true });
const api = await crearApiAjustesPrueba();
api.estado.edicionClientes = true;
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
      await pagina.goto(`${servidor.origen}/clientes`);
      await pagina.getByRole('link', { name: 'Nuevo cliente', exact: true }).click();
      const formulario = pagina.locator('nu-cliente-formulario').filter({ visible: true });
      const nombre = formulario.getByRole('textbox', { name: 'Nombre', exact: true });
      await expect(nombre).toBeVisible();
      await contexto.setOffline(true);
      await formulario.getByRole('button', { name: 'Guardar cliente', exact: true }).click();
      await expect(
        formulario.getByRole('alert').filter({ hasText: 'Revisa los campos marcados' }),
      ).toHaveText('Revisa los campos marcados antes de guardar.');
      await nombre.fill('Abarrotes de prueba');
      const correo = formulario.getByRole('textbox', { name: 'Correo (opcional)', exact: true });
      await correo.fill('correo inválido');
      await correo.blur();
      await expect(
        formulario.getByText('Escribe un correo válido o deja el campo vacío.', { exact: true }),
      ).toBeVisible();
      await correo.fill('cliente@ejemplo.invalid');
      await formulario
        .getByRole('textbox', { name: 'Teléfono (opcional)', exact: true })
        .fill('55 1234 5678');
      await formulario
        .getByRole('textbox', { name: 'WhatsApp (opcional)', exact: true })
        .fill('55 1234 5678');
      await formulario
        .getByRole('textbox', { name: 'Límite de crédito (opcional)', exact: true })
        .fill('1500.50');
      await formulario.getByRole('textbox', { name: 'Días de crédito', exact: true }).fill('30');
      await nombre.blur();
      await formulario
        .getByRole('link', { name: 'Volver a clientes', exact: true })
        .scrollIntoViewIfNeeded();
      if (capturar)
        await pagina.screenshot({
          path: path.join(capturas, `formulario-${width}-${colorScheme}.png`),
          animations: 'disabled',
        });
      const analisis = await new AxeBuilder({ page: pagina })
        .include('nu-cliente-formulario')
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
      await formulario.getByRole('button', { name: 'Guardar cliente', exact: true }).click();
      await expect(formulario.getByRole('status')).toHaveText(
        'Cliente guardado en este dispositivo. Se enviará cuando haya conexión.',
      );
      await formulario.getByRole('link', { name: 'Volver a la lista', exact: true }).click();
      const lista = pagina.locator('nu-clientes').filter({ visible: true });
      await expect(lista.getByRole('status')).toHaveText('1 cliente encontrado');
      await expect(
        lista.getByText('Pendiente de enviar', { exact: true }).filter({ visible: true }),
      ).toBeVisible();
      await lista
        .getByText('Abarrotes de prueba', { exact: true })
        .filter({ visible: true })
        .click();
      await pagina
        .locator('nu-cliente-detalle')
        .filter({ visible: true })
        .getByRole('link', { name: 'Editar cliente', exact: true })
        .click();
      await expect(nombre).toHaveValue('Abarrotes de prueba');
      await expect(
        formulario.getByRole('textbox', { name: 'Teléfono (opcional)', exact: true }),
      ).toHaveValue('+525512345678');
      await nombre.fill('Abarrotes editados sin red');
      await formulario.getByRole('button', { name: 'Guardar cliente', exact: true }).click();
      await expect(formulario.getByRole('status')).toBeVisible();
      await formulario.getByRole('link', { name: 'Volver a la lista', exact: true }).click();
      const buscar = lista.getByRole('searchbox', { name: 'Buscar clientes' });
      await buscar.fill('editados');
      await expect(lista.getByRole('status')).toHaveText('1 cliente encontrado');
      // Volver a Nuevo debe reiniciar una página que Ionic conserva en memoria.
      await lista.getByRole('link', { name: 'Nuevo cliente', exact: true }).click();
      await expect(nombre).toHaveValue('');
      await nombre.fill('Captura sin guardar');
      await formulario.getByRole('link', { name: 'Cancelar', exact: true }).click();
      const alerta = pagina.getByRole('alertdialog');
      await expect(alerta).toContainText('Descartar cambios del cliente');
      await alerta.getByRole('button', { name: 'Seguir editando', exact: true }).click();
      await expect(nombre).toHaveValue('Captura sin guardar');
      await formulario.getByRole('link', { name: 'Cancelar', exact: true }).click();
      await pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Descartar cambios', exact: true })
        .click();
      await expect(lista.getByRole('heading', { name: 'Clientes', exact: true })).toBeVisible();
      assert.deepEqual(errores, []);
      await contexto.close();
    }
  api.estado.edicionClientes = false;
  const denegada = await navegador.newPage();
  await denegada.goto(`${servidor.origen}/clientes/nuevo`);
  await expect(denegada).toHaveURL(/sin-acceso\?motivo=permiso$/u);
  await denegada.close();
  console.log(
    'Formulario aprobado en seis vistas: validación al salir, alta/edición y búsqueda sin red, teléfono canónico, guardado pendiente, página reutilizada, descarte explícito, permisos y axe sin fallas graves.',
  );
} finally {
  await navegador.close();
  await servidor.cerrar();
  await api.cerrar();
}
