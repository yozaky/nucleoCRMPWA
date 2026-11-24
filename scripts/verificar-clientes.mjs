import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { clienteSchema, cambioSyncSchema, crearId } from '../packages/shared/dist/index.js';
import { crearApiAjustesPrueba, perfilAjustes } from './fixtures-ajustes.mjs';
import { servirAppPrueba } from './servidor-app-prueba.mjs';

const capturar = process.argv.includes('--capturas');
const capturas = fileURLToPath(new URL('../docs/capturas/T-UX.8a/', import.meta.url));
if (capturar) await mkdir(capturas, { recursive: true });
const api = await crearApiAjustesPrueba();
const servidor = await servirAppPrueba(api.origen);
const edge = path.join(
  process.env['PROGRAMFILES(X86)'] ?? '',
  'Microsoft/Edge/Application/msedge.exe',
);
const omitirGuia = () => globalThis.localStorage.setItem('nu_guia_completada', '1');
const modelo = clienteSchema.parse({
  id: crearId(),
  empresa_id: perfilAjustes.empresa.id,
  version: 1,
  creado_en: '2026-10-19T12:00:00Z',
  actualizado_en: '2026-10-19T12:00:00Z',
  eliminado_en: null,
  creado_por: perfilAjustes.membresia.id,
  actualizado_por: perfilAjustes.membresia.id,
  tipo: 'persona',
  nombre: 'Cliente sintético',
  razon_social: null,
  rfc: null,
  regimen_fiscal: null,
  cp_fiscal: null,
  uso_cfdi_defecto: null,
  correo: null,
  telefono: '+525512345678',
  whatsapp: null,
  origen: 'manual',
  ciclo: 'cliente',
  responsable_id: perfilAjustes.membresia.id,
  limite_credito: null,
  dias_credito: 0,
  saldo_cache: '0.00',
  acepta_contacto: true,
  aviso_entregado_en: null,
  bloqueado_en: null,
  anonimizado_en: null,
});
const nombres = [
  'Abarrotes El Encino',
  'Ángela López',
  'Comercial del Centro',
  'Ferretería La Estación',
  'Papelería Robles',
  'Taller Martínez',
];
const cambios = Array.from({ length: 125 }, (_, i) => {
  const id = crearId();
  return cambioSyncSchema.parse({
    entidad: 'cliente',
    id,
    version: 1,
    accion: 'upsert',
    datos: {
      ...modelo,
      id,
      nombre: nombres[i] ?? `Cliente sintético ${i}`,
      telefono: i === 124 ? '+528112345678' : modelo.telefono,
      ciclo: i % 2 ? 'prospecto' : 'cliente',
      saldo_cache: i === 1 ? '-0.01' : i === 0 ? '1234.50' : '0.00',
    },
  });
});
/** @type {import('@playwright/test').Browser | undefined} */
let navegador;
try {
  navegador = await chromium.launch({
    headless: true,
    ...(existsSync(edge) ? { channel: 'msedge' } : {}),
  });
  for (const colorScheme of /** @type {const} */ (['light', 'dark'])) {
    for (const [width, height] of [
      [375, 812],
      [768, 1024],
      [1280, 800],
    ]) {
      assert.ok(width && height);
      api.estado.cambiosClientes = cambios;
      api.estado.rol = 'dueno';
      const contexto = await navegador.newContext({
        colorScheme,
        viewport: { width, height },
        reducedMotion: 'reduce',
        serviceWorkers: 'block',
      });
      const pagina = await contexto.newPage();
      await pagina.addInitScript(omitirGuia);
      /** @type {string[]} */
      const errores = [];
      pagina.on('pageerror', (error) => errores.push(error.message));
      await pagina.goto(`${servidor.origen}/clientes`);
      const pantalla = pagina.locator('nu-clientes').filter({ visible: true });
      await expect(pantalla.getByRole('heading', { name: 'Clientes', exact: true })).toBeVisible();
      await expect(pantalla.getByRole('status')).toHaveText('125 clientes encontrados');
      const lista = pantalla.getByRole('list', { name: 'Clientes encontrados' });
      const tabla = pantalla.getByRole('table');
      await expect(pantalla.locator('table')).toHaveCount(width >= 768 ? 1 : 0);
      await expect(pantalla.locator('cdk-virtual-scroll-viewport')).toHaveCount(
        width < 768 ? 1 : 0,
      );
      if (width >= 768) {
        await expect(tabla).toBeVisible();
        await expect(tabla.locator('tbody tr')).toHaveCount(50);
        await expect(tabla.locator('tbody tr').first()).toContainText('$1,234.50');
        await pantalla.getByRole('button', { name: 'Saldo', exact: true }).focus();
        await pagina.keyboard.press('Enter');
        await expect(tabla.locator('tbody tr').first()).toContainText('Ángela López');
        await expect(tabla.getByRole('columnheader', { name: 'Saldo' })).toHaveAttribute(
          'aria-sort',
          'ascending',
        );
        await pantalla.getByRole('button', { name: 'Cliente', exact: true }).click();
        await expect(tabla.locator('tbody tr').first()).toContainText('Abarrotes El Encino');
      } else {
        await expect(lista).toBeVisible();
        assert.ok(
          (await lista.getByRole('listitem').count()) < 50,
          'La lista debe renderizar una ventana de filas.',
        );
      }
      if (capturar) {
        for (const cerrar of await pagina
          .locator('ion-toast')
          .getByRole('button', { name: 'Cerrar' })
          .all()) {
          if (await cerrar.isVisible()) await cerrar.click();
        }
        await pagina.screenshot({
          path: path.join(capturas, `lista-${width}-${colorScheme}.png`),
          animations: 'disabled',
        });
      }
      const resultados = await new AxeBuilder({ page: pagina })
        .include('nu-clientes')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      assert.deepEqual(
        resultados.violations
          .filter((v) => v.impact === 'serious' || v.impact === 'critical')
          .map((v) => ({
            id: v.id,
            nodos: v.nodes.map((n) => ({ target: n.target, detalle: n.failureSummary })),
          })),
        [],
      );
      await pantalla.getByRole('button', { name: 'Siguiente', exact: true }).click();
      await expect(pantalla.getByText('Página 2', { exact: true })).toBeVisible();
      await pantalla.getByRole('button', { name: 'Anterior', exact: true }).click();
      await expect(pantalla.getByText('Página 1', { exact: true })).toBeVisible();
      const buscar = pantalla.getByRole('searchbox', { name: 'Buscar clientes' });
      await buscar.fill('cliente sintético 124');
      await expect(pantalla.getByRole('status')).toHaveText('1 cliente encontrado');
      await buscar.fill('angela lopez');
      await expect(pantalla.getByRole('status')).toHaveText('1 cliente encontrado');
      await buscar.fill('inexistente');
      await expect(
        pantalla.getByText('No hay clientes con esa búsqueda y etapa.', { exact: true }),
      ).toBeVisible();
      await pantalla.getByRole('button', { name: 'Quitar filtros', exact: true }).first().click();
      await expect(pantalla.getByRole('status')).toHaveText('125 clientes encontrados');
      await pantalla
        .locator('ion-select')
        .filter({ has: pagina.locator('ion-select-option[value="prospecto"]') })
        .click();
      await pagina.getByRole('radio', { name: 'Prospectos', exact: true }).click();
      await expect(pantalla.getByRole('status')).toHaveText('62 clientes encontrados');
      await contexto.setOffline(true);
      await expect(
        pagina.getByText('Sin conexión. Tus cambios se enviarán cuando haya internet.', {
          exact: false,
        }),
      ).toBeVisible();
      await buscar.fill('angela');
      await expect(pantalla.getByRole('status')).toHaveText('1 cliente encontrado');
      await buscar.fill('(81) 1234-5678');
      await expect(pantalla.getByRole('status')).toHaveText('0 clientes encontrados');
      await pantalla.getByRole('button', { name: 'Quitar filtros', exact: true }).first().click();
      await buscar.fill('(81) 1234-5678');
      await expect(pantalla.getByRole('status')).toHaveText('1 cliente encontrado');
      await contexto.setOffline(false);
      assert.deepEqual(errores, []);
      await contexto.close();
    }
  }
  // Una sesión nueva de caja recibe únicamente los campos de su proyección.
  api.estado.rol = 'caja_almacen';
  api.estado.cambiosClientes = cambios.slice(0, 1).map((c) =>
    cambioSyncSchema.parse({
      ...c,
      datos: {
        id: c.id,
        nombre: 'Cliente de caja',
        telefono: '+525512345678',
        saldo_cache: '10.00',
      },
    }),
  );
  const caja = await navegador.newPage({ viewport: { width: 1280, height: 800 } });
  await caja.addInitScript(omitirGuia);
  await caja.goto(`${servidor.origen}/clientes`);
  const vistaCaja = caja.locator('nu-clientes').filter({ visible: true });
  await expect(vistaCaja.getByRole('status')).toHaveText('1 cliente encontrado');
  await expect(vistaCaja.getByRole('columnheader', { name: 'Etapa', exact: true })).toHaveCount(0);
  await expect(vistaCaja.getByRole('cell', { name: '$10.00', exact: true })).toBeVisible();
  await caja.close();
  api.estado.rol = 'dueno';
  api.estado.cambiosClientes = [];
  const vacia = await navegador.newPage();
  await vacia.addInitScript(omitirGuia);
  await vacia.goto(`${servidor.origen}/clientes`);
  await expect(
    vacia.getByText('Aún no hay clientes guardados en este dispositivo.', { exact: true }),
  ).toBeVisible();
  await expect(
    vacia.getByRole('link', { name: 'Revisar sincronización', exact: true }),
  ).toBeVisible();
  await vacia.close();
  console.log(
    'Clientes aprobados en seis combinaciones: búsqueda global/local sin red, filtros, orden, paginación, lista virtual, caja, vacío, teclado y axe sin violaciones graves.',
  );
} finally {
  await navegador?.close();
  await servidor.cerrar();
  await api.cerrar();
}
