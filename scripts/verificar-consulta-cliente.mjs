import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import {
  crearId,
  notaSchema,
  cotizacionSchema,
  pedidoSchema,
  notaVentaSchema,
  cambioSyncSchema,
} from '../packages/shared/dist/index.js';
import { crearApiAjustesPrueba } from './fixtures-ajustes.mjs';
import { clienteSintetico, cambioClienteSintetico } from './fixtures-cliente-simple.mjs';
import { servirAppPrueba } from './servidor-app-prueba.mjs';
const capturar = process.argv.includes('--capturas');
const capturas = fileURLToPath(new URL('../docs/capturas/T4.4c3/', import.meta.url));
if (capturar) await mkdir(capturas, { recursive: true });
const api = await crearApiAjustesPrueba();
api.estado.permisosAdicionales.push('ventas.ver');
api.estado.capacidadesAdicionales.push('ventas');
const cliente = clienteSintetico({
  saldo_cache: '1234.50',
  dias_credito: 30,
  limite_credito: '2500.00',
});
const comunes = {
  empresa_id: cliente.empresa_id,
  creado_en: cliente.creado_en,
  actualizado_en: cliente.actualizado_en,
  creado_por: cliente.creado_por,
  actualizado_por: cliente.actualizado_por,
  version: 1,
  eliminado_en: null,
  cliente_id: cliente.id,
};
const nota = notaSchema.parse({
  ...comunes,
  id: crearId(),
  autor_id: cliente.creado_por,
  oportunidad_id: null,
  contenido: 'Solicita entrega por la mañana.\nConfirmar antes de salir. <b>Texto de la nota</b>',
  fijada: true,
});
const documento = {
  ...comunes,
  folio_local: null,
  vendedor_id: cliente.creado_por,
  subtotal: '1064.22',
  impuestos_total: '170.28',
  descuento_total: '0.00',
  total: '1234.50',
};
const cotizacion = cotizacionSchema.parse({
  ...documento,
  id: crearId(),
  folio: 'COT-000042',
  oportunidad_id: null,
  estado: 'enviada',
  fecha_emision: '2026-10-19',
  vigencia_hasta: '2026-10-31',
  moneda: 'MXN',
  condiciones: null,
  notas_internas: 'Dato interno que no se muestra',
  pdf_archivo_id: null,
  enviada_en: null,
  aceptada_en: null,
});
const pedido = pedidoSchema.parse({
  ...documento,
  id: crearId(),
  folio: 'PED-000018',
  cotizacion_id: null,
  direccion_entrega_id: null,
  estado: 'confirmado',
  fecha_pedido: '2026-10-19',
  entrega_estimada: null,
  notas: null,
});
const venta = notaVentaSchema.parse({
  ...documento,
  id: crearId(),
  folio: 'NV-000007',
  pedido_id: null,
  cotizacion_id: null,
  almacen_id: null,
  estado: 'emitida',
  condicion_pago: 'credito',
  fecha_emision: '2026-10-19',
  fecha_vencimiento: '2026-11-18',
  total_pagado: '100.00',
  saldo: '1134.50',
  estatus_cobro: 'parcial',
  cancelada_en: null,
  motivo_cancelacion: null,
  cfdi_estado: 'sin_factura',
});
api.estado.cambiosClientes = [
  cambioClienteSintetico(cliente),
  .../** @type {const} */ ([
    ['nota', nota],
    ['cotizacion', cotizacion],
    ['pedido', pedido],
    ['nota_venta', venta],
  ]).map(([entidad, datos]) =>
    cambioSyncSchema.parse({ entidad, id: datos.id, version: 1, accion: 'upsert', datos }),
  ),
];
const cambiosBase = api.estado.cambiosClientes;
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
      const probarPaginacion = width === 375 && colorScheme === 'light';
      api.estado.cambiosClientes = probarPaginacion
        ? [
            ...cambiosBase,
            ...Array.from({ length: 51 }, (_, i) => {
              const n = notaSchema.parse({
                ...nota,
                id: crearId(),
                contenido: `Seguimiento sintético ${i + 1}`,
                fijada: false,
              });
              return cambioSyncSchema.parse({
                entidad: 'nota',
                id: n.id,
                version: 1,
                accion: 'upsert',
                datos: n,
              });
            }),
          ]
        : cambiosBase;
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
      await pagina.waitForLoadState('networkidle');
      await contexto.setOffline(true);
      for (const vista of ['Notas', 'Documentos', 'Saldo']) {
        await ficha.locator(`ion-segment-button[value="${vista.toLowerCase()}"]`).click();
        const panel = ficha.locator(
          vista === 'Notas' ? 'nu-historial-cliente' : 'nu-consulta-cliente',
        );
        await expect(
          panel.getByRole('heading', {
            name: vista === 'Notas' ? 'Notas e historial' : vista,
            exact: true,
          }),
        ).toBeVisible();
        if (vista === 'Notas') {
          await expect(panel.getByText(nota.contenido, { exact: true })).toBeVisible();
          await expect(panel.getByText('Nota fijada', { exact: true })).toBeVisible();
          assert.equal(await panel.locator('b').count(), 0);
        }
        if (vista === 'Documentos') {
          await expect(
            panel.getByText('COT-000042', { exact: true }).filter({ visible: true }),
          ).toBeVisible();
          await expect(
            panel.getByText('19 oct 2026', { exact: true }).filter({ visible: true }),
          ).toBeVisible();
          for (const [nombre, folio] of /** @type {const} */ ([
            ['Pedidos', 'PED-000018'],
            ['Notas de venta', 'NV-000007'],
          ])) {
            await panel.locator('ion-select').click();
            await pagina.getByRole('radio', { name: nombre, exact: true }).click();
            await expect(pagina.locator('ion-popover')).toHaveCount(0);
            await expect(
              panel.getByText(folio, { exact: true }).filter({ visible: true }),
            ).toBeVisible();
          }
          await expect(
            panel.getByText('Dato interno que no se muestra', { exact: true }),
          ).toHaveCount(0);
        }
        if (vista === 'Saldo') {
          await expect(panel.getByText('Saldo por cobrar', { exact: true })).toBeVisible();
          await expect(panel.getByText('$1,234.50', { exact: true })).toBeVisible();
          await expect(panel.getByText('$2,500.00', { exact: true })).toBeVisible();
          await expect(
            panel.getByRole('link', { name: 'Revisar sincronización', exact: true }),
          ).toBeVisible();
        }
        await ficha.locator('ion-segment').evaluate((e) => e.scrollIntoView({ block: 'start' }));
        if (capturar)
          await pagina.screenshot({
            path: path.join(capturas, `${vista.toLowerCase()}-${width}-${colorScheme}.png`),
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
        if (vista === 'Notas' && probarPaginacion) {
          await panel.getByRole('button', { name: 'Siguiente', exact: true }).click();
          await expect(panel.getByRole('status').filter({ hasText: 'Página 2' })).toHaveText(
            'Página 2',
          );
          await expect(panel.getByText(nota.contenido, { exact: true })).toHaveCount(0);
        }
      }
      assert.deepEqual(errores, []);
      await contexto.close();
    }
  api.estado.cambiosClientes = [cambioClienteSintetico(cliente)];
  api.estado.capacidadesAdicionales = [];
  const faltantes = await navegador.newPage();
  await faltantes.goto(`${servidor.origen}/clientes/${cliente.id}`);
  const ficha = faltantes.locator('nu-cliente-detalle').filter({ visible: true });
  await ficha.locator('ion-segment-button[value="notas"]').click();
  await expect(ficha.getByRole('status')).toHaveText(
    'Las notas aún no están disponibles en este dispositivo.',
  );
  await ficha.locator('ion-segment-button[value="documentos"]').click();
  await expect(ficha.getByRole('status')).toHaveText('Los documentos requieren el módulo Ventas.');
  await faltantes.close();
  api.estado.capacidadesAdicionales.push('ventas');
  api.estado.permisosAdicionales = [];
  api.estado.cambiosClientes = [
    cambioClienteSintetico(clienteSintetico({ ...cliente, saldo_cache: '-0.01' })),
  ];
  const restringida = await navegador.newPage();
  await restringida.goto(`${servidor.origen}/clientes/${cliente.id}`);
  const consulta = restringida.locator('nu-cliente-detalle').filter({ visible: true });
  await consulta.locator('ion-segment-button[value="documentos"]').click();
  await expect(consulta.getByRole('status')).toHaveText(
    'No tienes permiso para consultar estos documentos.',
  );
  await consulta.locator('ion-segment-button[value="saldo"]').click();
  await expect(consulta.getByText('Saldo a favor', { exact: true })).toBeVisible();
  await expect(consulta.getByText('-$0.01', { exact: true })).toBeVisible();
  await restringida.close();
  api.estado.rol = 'caja_almacen';
  api.estado.cambiosClientes = [
    cambioSyncSchema.parse({
      entidad: 'cliente',
      id: cliente.id,
      version: 1,
      accion: 'upsert',
      datos: {
        id: cliente.id,
        nombre: cliente.nombre,
        telefono: cliente.telefono,
        saldo_cache: cliente.saldo_cache,
      },
    }),
  ];
  const caja = await navegador.newPage();
  await caja.goto(`${servidor.origen}/clientes/${cliente.id}`);
  const reducida = caja.locator('nu-cliente-detalle').filter({ visible: true });
  await expect(reducida.getByText('$1,234.50', { exact: true })).toBeVisible();
  await expect(reducida.getByRole('tab')).toHaveCount(0);
  await caja.close();
  console.log(
    'Consulta aprobada en seis vistas: Notas/Documentos/Saldo sin red, tres tipos de documento, texto seguro, datos no descargados, capacidad, Caja y axe sin fallas graves.',
  );
} finally {
  await navegador.close();
  await servidor.cerrar();
  await api.cerrar();
}
