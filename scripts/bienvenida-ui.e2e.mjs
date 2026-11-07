import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import {
  app,
  cliente,
  ConfigService,
  cuentaVerificada,
  empresaDelCorreo,
  origen,
} from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import { servirAppPrueba } from './servidor-app-prueba.mjs';

const TAREA = 'T8.7';
const CARPETA_CAPTURAS = path.join(RAIZ_REPOSITORIO, 'docs/capturas', TAREA);

const DIMENSIONES = /** @type {const} */ ([
  [375, 812],
  [768, 1024],
  [1280, 800],
]);

const TEMAS = /** @type {const} */ (['light', 'dark']);

/**
 * @param {import('@playwright/test').Page} pagina
 * @param {string} nombre
 */
async function guardarCaptura(pagina, nombre) {
  await mkdir(CARPETA_CAPTURAS, { recursive: true });
  await pagina.evaluate(async () => {
    await globalThis.document.fonts.ready;
    await new Promise((resolve) =>
      globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(resolve)),
    );
  });
  await pagina.screenshot({
    path: path.join(CARPETA_CAPTURAS, `${nombre}.png`),
    animations: 'disabled',
  });
}

/**
 * @param {import('@playwright/test').Page} pagina
 * @param {string} selector
 */
async function revisarAccesibilidad(pagina, selector) {
  const analisis = await new AxeBuilder({ page: pagina })
    .include(selector)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();

  const graves = analisis.violations.filter(
    (v) => (v.impact === 'serious' || v.impact === 'critical') && v.id !== 'target-size',
  );

  assert.deepEqual(
    graves.map((v) => ({ id: v.id, nodos: v.nodes.map((n) => n.failureSummary) })),
    [],
  );
}

/**
 * @param {number} width
 * @param {number} height
 * @param {'light'|'dark'} colorScheme
 * @param {boolean} marcarCompletada
 * @param {'gratis'|'inicio'|'negocio'|'crece'} plan
 */
async function abrirSesion(width, height, colorScheme, marcarCompletada = false, plan = 'gratis') {
  const datos = await cuentaVerificada();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);

  if (plan !== 'gratis') {
    await cliente.query('BEGIN');
    try {
      await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [cuenta.id]);
      await cliente.query(
        'UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave=$2) WHERE empresa_id=$1',
        [cuenta.id, plan],
      );
      await cliente.query('COMMIT');
    } catch (e) {
      await cliente.query('ROLLBACK');
      throw e;
    }
  }

  const servidor = await servirAppPrueba(origen);
  app.get(ConfigService).set('APP_ORIGIN', servidor.origen);

  const edge = path.join(
    process.env['PROGRAMFILES(X86)'] ?? '',
    'Microsoft/Edge/Application/msedge.exe',
  );
  const navegador = await chromium.launch({
    headless: true,
    ...(existsSync(edge) ? { channel: 'msedge' } : {}),
  });

  try {
    const contexto = await navegador.newContext({
      viewport: { width, height },
      colorScheme,
      serviceWorkers: 'block',
      reducedMotion: 'reduce',
    });

    if (marcarCompletada) {
      await contexto.addInitScript(() => {
        try {
          globalThis.localStorage.setItem('nu_guia_completada', '1');
        } catch (_e) {
          void _e;
        }
      });
    }

    const pagina = await contexto.newPage();
    await pagina.goto(`${servidor.origen}/acceso`);
    await pagina.getByLabel('Correo electrónico', { exact: true }).fill(datos.correo);
    await pagina.getByLabel('Contraseña', { exact: true }).fill(datos.password);
    await pagina.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
    await pagina.waitForURL('**/inicio');

    return {
      pagina,
      contexto,
      cuenta,
      base: servidor.origen,
      cerrar: async () => {
        await navegador.close();
        await servidor.cerrar();
      },
    };
  } catch (e) {
    await navegador.close();
    await servidor.cerrar();
    throw e;
  }
}

test(
  'Guía de bienvenida se muestra al primer acceso, permite navegar y reabrirse desde Ajustes',
  { timeout: 180000 },
  async () => {
    const p = await abrirSesion(1280, 800, 'light', false);
    try {
      // 1. Verificar que la guía de bienvenida aparece automáticamente tras iniciar sesión
      const modal = p.pagina.locator('ion-modal.modal-guia-bienvenida');
      await expect(modal).toBeVisible({ timeout: 15000 });
      await expect(modal.locator('#titulo-guia')).toHaveText('Bienvenido a Núcleo');
      await expect(modal.locator('.item-paso')).toHaveCount(4);

      // 2. Capturas de la guía en claro y oscuro en los 3 tamaños
      for (const tema of TEMAS) {
        for (const [ancho, alto] of DIMENSIONES) {
          await p.pagina.setViewportSize({ width: ancho, height: alto });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await p.pagina.evaluate((esOscuro) => {
            const html = globalThis.document.documentElement;
            if (esOscuro) {
              html.classList.add('ion-palette-dark');
            } else {
              html.classList.remove('ion-palette-dark');
            }
          }, tema === 'dark');
          await p.pagina.waitForTimeout(150);

          const nombre = `guia-bienvenida-${tema === 'light' ? 'claro' : 'oscuro'}-${ancho}x${alto}`;
          await guardarCaptura(p.pagina, nombre);
        }
      }

      // 3. Revisar accesibilidad del modal
      await revisarAccesibilidad(p.pagina, 'ion-modal.modal-guia-bienvenida');

      // 4. Completar un paso de la guía (clic en paso 1: Agregar cliente)
      const primerBoton = modal.locator('.boton-accion-paso').first();
      await primerBoton.click();

      // Debe navegar a /clientes/nuevo y cerrar el modal
      await expect(modal).not.toBeVisible();
      await p.pagina.waitForURL('**/clientes/nuevo');

      // 5. Verificar migaja de pan y marcado de navegación
      const migaja = p.pagina.locator('.migaja');
      await expect(migaja).toBeVisible();
      await expect(migaja.locator('.migaja-seccion')).toHaveText('Clientes');
      await expect(migaja.locator('.migaja-actual')).toHaveText('Nuevo cliente');

      // 6. Capturas de la navegación clara con migaja de pan y marcado activo
      for (const tema of TEMAS) {
        for (const [ancho, alto] of DIMENSIONES) {
          await p.pagina.setViewportSize({ width: ancho, height: alto });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await p.pagina.evaluate((esOscuro) => {
            const html = globalThis.document.documentElement;
            if (esOscuro) {
              html.classList.add('ion-palette-dark');
            } else {
              html.classList.remove('ion-palette-dark');
            }
          }, tema === 'dark');
          await p.pagina.waitForTimeout(150);

          const nombre = `navegacion-${tema === 'light' ? 'claro' : 'oscuro'}-${ancho}x${alto}`;
          await guardarCaptura(p.pagina, nombre);
        }
      }

      // 7. Verificar que quedó guardada como completada en localStorage
      const completada = await p.pagina.evaluate(() => {
        return globalThis.localStorage.getItem('nu_guia_completada');
      });
      assert.equal(completada, '1');

      // 8. Navegar a Ajustes y reabrir la guía manualmente
      await p.pagina.goto(p.base + '/ajustes');
      const itemGuia = p.pagina.locator('#ajustes-guia-bienvenida');
      await expect(itemGuia).toBeVisible();
      await itemGuia.click();

      // El modal debe volver a abrirse
      await expect(modal).toBeVisible();
      await expect(modal.locator('#titulo-guia')).toHaveText('Bienvenido a Núcleo');

      // Omitir guía
      const botonOmitir = modal.locator('.boton-omitir');
      await expect(botonOmitir).toBeVisible();
      await botonOmitir.click();
      await expect(modal).not.toBeVisible();
    } finally {
      await p.cerrar();
    }
  },
);

test(
  'Ayuda contextual y refuerzo de estados vacíos funcionan de manera sobria y accesible',
  { timeout: 180000 },
  async () => {
    const p = await abrirSesion(1280, 800, 'light', true, 'inicio');
    try {
      // 1. Visitar clientes y verificar estado vacío reforzado
      await p.pagina.goto(p.base + '/clientes');
      const vacio = p.pagina.locator('nu-vacio');
      await expect(vacio).toBeVisible({ timeout: 10000 });
      await expect(vacio.locator('.mensaje')).toHaveText(
        'Aún no hay clientes guardados en este dispositivo.',
      );
      await expect(vacio.locator('.descripcion')).toContainText(
        'Registra a tus clientes y prospectos para darles seguimiento',
      );

      // 2. Visitar formulario de cotización y comprobar ayuda contextual en IVA
      await p.pagina.goto(p.base + '/ventas/cotizaciones/nueva');
      const botonAyudaIva = p.pagina.locator('#ayuda-partida-iva-0');
      await expect(botonAyudaIva).toBeVisible({ timeout: 10000 });

      // Clic para abrir el popover
      await botonAyudaIva.click();
      const popover = p.pagina.locator('ion-popover');
      await expect(popover).toBeVisible();
      await expect(popover.locator('.titulo-ayuda')).toHaveText('Precio con IVA');
      await expect(popover.locator('.texto-ayuda')).toContainText(
        'Actívalo si el precio capturado ya incluye el impuesto',
      );

      // Captura de la ayuda contextual
      for (const tema of TEMAS) {
        await p.pagina.setViewportSize({ width: 768, height: 1024 });
        await p.pagina.emulateMedia({ colorScheme: tema });
        await p.pagina.evaluate((esOscuro) => {
          const html = globalThis.document.documentElement;
          if (esOscuro) {
            html.classList.add('ion-palette-dark');
          } else {
            html.classList.remove('ion-palette-dark');
          }
        }, tema === 'dark');
        await p.pagina.waitForTimeout(150);

        const nombre = `ayuda-contextual-${tema === 'light' ? 'claro' : 'oscuro'}-768x1024`;
        await guardarCaptura(p.pagina, nombre);
      }

      await revisarAccesibilidad(p.pagina, 'nu-cotizacion-partidas');
    } finally {
      await p.cerrar();
    }
  },
);
