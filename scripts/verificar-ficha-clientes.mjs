import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { clienteSchema, cambioSyncSchema, crearId } from '../packages/shared/dist/index.js';
import { crearApiAjustesPrueba, perfilAjustes } from './fixtures-ajustes.mjs';
import { servirAppPrueba } from './servidor-app-prueba.mjs';

const capturar = process.argv.includes('--capturas');
const capturas = fileURLToPath(new URL('../docs/capturas/T4.4c1/', import.meta.url));
if (capturar) await mkdir(capturas, { recursive: true });
const api = await crearApiAjustesPrueba();
api.estado.edicionClientes = true;
const c = clienteSchema.parse({
  id: crearId(),
  empresa_id: perfilAjustes.empresa.id,
  version: 1,
  creado_en: '2026-10-19T12:00:00Z',
  actualizado_en: '2026-10-19T12:00:00Z',
  eliminado_en: null,
  creado_por: perfilAjustes.membresia.id,
  actualizado_por: perfilAjustes.membresia.id,
  tipo: 'empresa',
  nombre: 'Ferretería El Encino',
  razon_social: 'Ferretería de ejemplo',
  rfc: null,
  regimen_fiscal: null,
  cp_fiscal: null,
  uso_cfdi_defecto: null,
  correo: 'contacto@ejemplo.invalid',
  telefono: '+525512345678',
  whatsapp: '+525512345678',
  origen: 'manual',
  ciclo: 'cliente',
  responsable_id: perfilAjustes.membresia.id,
  limite_credito: '1500.50',
  dias_credito: 30,
  saldo_cache: '1234.50',
  acepta_contacto: true,
  aviso_entregado_en: null,
  bloqueado_en: null,
  anonimizado_en: null,
});
const cambio = cambioSyncSchema.parse({
  entidad: 'cliente',
  id: c.id,
  version: 1,
  accion: 'upsert',
  datos: c,
});
api.estado.cambiosClientes = [cambio];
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
      const lista = pagina.locator('nu-clientes').filter({ visible: true });
      await expect(lista.getByRole('status')).toHaveText('1 cliente encontrado');
      await pagina.waitForLoadState('networkidle');
      await contexto.setOffline(true);
      await lista.getByText(c.nombre, { exact: true }).filter({ visible: true }).click();
      const ficha = pagina.locator('nu-cliente-detalle').filter({ visible: true });
      await expect(ficha.getByRole('heading', { name: c.nombre, exact: true })).toBeVisible();
      await expect(ficha.getByRole('link', { name: 'Llamar', exact: true })).toHaveAttribute(
        'href',
        'tel:+525512345678',
      );
      await expect(
        ficha.getByRole('link', { name: 'Enviar por WhatsApp', exact: true }),
      ).toHaveAttribute('href', 'https://wa.me/525512345678');
      await expect(ficha.getByRole('link', { name: 'Editar cliente', exact: true })).toBeVisible();
      await expect(ficha.getByText('$1,234.50', { exact: true })).toBeVisible();
      if (capturar)
        await pagina.screenshot({
          path: path.join(capturas, `ficha-${width}-${colorScheme}.png`),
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
      await ficha.getByRole('link', { name: 'Volver a clientes', exact: true }).click();
      await expect(lista.getByRole('heading', { name: 'Clientes', exact: true })).toBeVisible();
      assert.deepEqual(errores, []);
      await contexto.close();
    }
  api.estado.rol = 'caja_almacen';
  api.estado.edicionClientes = false;
  api.estado.cambiosClientes = [
    cambioSyncSchema.parse({
      ...cambio,
      datos: { id: c.id, nombre: c.nombre, telefono: c.telefono, saldo_cache: c.saldo_cache },
    }),
  ];
  const caja = await navegador.newPage();
  await caja.goto(`${servidor.origen}/clientes/${c.id}`);
  const ficha = caja.locator('nu-cliente-detalle').filter({ visible: true });
  await expect(ficha.getByRole('heading', { name: c.nombre, exact: true })).toBeVisible();
  await expect(ficha.getByRole('link', { name: 'Editar cliente', exact: true })).toHaveCount(0);
  await expect(ficha.getByRole('link', { name: 'Enviar por WhatsApp', exact: true })).toHaveCount(
    0,
  );
  await expect(ficha.getByText('contacto@ejemplo.invalid', { exact: true })).toHaveCount(0);
  await caja.goto(`${servidor.origen}/clientes/${crearId()}`);
  await expect(
    caja.getByText(
      'No se encontró el cliente en este dispositivo. Revisa la sincronización o vuelve a Clientes.',
      { exact: true },
    ),
  ).toBeVisible();
  await caja.close();
  console.log(
    'Ficha aprobada en seis vistas: navegación desde la lista, resumen, enlaces tel/wa.me sin envío, lectura sin red, caja, inexistente y axe sin fallas graves.',
  );
} finally {
  await navegador.close();
  await servidor.cerrar();
  await api.cerrar();
}
