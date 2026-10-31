import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { chromium, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { app, ConfigService, origen as origenApi } from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import { servirAppPrueba } from './servidor-app-prueba.mjs';

/** @typedef {{ credential: string }} RespuestaGoogle */
/** @typedef {{ callback: (respuesta: RespuestaGoogle) => void }} OpcionesGoogle */
/**
 * @typedef {{
 *   accounts: { id: {
 *     initialize: (opciones: OpcionesGoogle) => void;
 *     prompt: () => void;
 *     cancel: () => void;
 *   } };
 * }} GoogleSimulado
 */

const capturasDir = path.join(RAIZ_REPOSITORIO, 'docs/capturas/T8.6d');
const edge = path.join(
  process.env['PROGRAMFILES(X86)'] ?? '',
  'Microsoft/Edge/Application/msedge.exe',
);

test(
  'interfaz de login con Google: sobria, accesible con axe, sensible a configuracion y capturas en claro y oscuro',
  { timeout: 180_000 },
  async () => {
    await mkdir(capturasDir, { recursive: true });
    const servidor = await servirAppPrueba(origenApi);
    app.get(ConfigService).set('APP_ORIGIN', servidor.origen);

    const navegador = await chromium.launch({
      headless: true,
      ...(existsSync(edge) ? { channel: 'msedge' } : {}),
    });

    try {
      // 1. Verificar que sin Google configurado, el botón no se muestra.
      const contextoSinGoogle = await navegador.newContext({
        viewport: { width: 375, height: 812 },
        colorScheme: 'light',
      });
      await contextoSinGoogle.route('**/nu-config.js', async (route) => {
        await route.fulfill({
          contentType: 'application/javascript',
          body: "globalThis.NUCLEO_CONFIG = Object.freeze({ apiOrigin: '', fcm: false });",
        });
      });
      const paginaSinGoogle = await contextoSinGoogle.newPage();
      await paginaSinGoogle.goto(`${servidor.origen}/acceso`);
      await expect(paginaSinGoogle.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
      await expect(paginaSinGoogle.locator('.boton-google')).toHaveCount(0);
      await contextoSinGoogle.close();

      // 2. Con Google configurado: verificar en claro y oscuro, 3 resoluciones, capturas y axe.
      for (const colorScheme of /** @type {const} */ (['light', 'dark'])) {
        for (const [width, height] of /** @type {[number, number][]} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          const context = await navegador.newContext({
            viewport: { width, height },
            colorScheme,
            reducedMotion: 'reduce',
          });

          // Inyectar configuración de Google y mock de GIS antes de cargar la página
          await context.addInitScript(() => {
            const tokenMock = 't'.repeat(120);
            /** @type {typeof globalThis & {
             *   NUCLEO_CONFIG?: Readonly<{ apiOrigin: string; fcm: boolean; googleClientId: string }>;
             *   google?: GoogleSimulado;
             *   __googleCallback?: (respuesta: RespuestaGoogle) => void;
             * }} */
            const ventana = globalThis;
            ventana.NUCLEO_CONFIG = Object.freeze({
              apiOrigin: '',
              fcm: false,
              googleClientId: '123456789-google.apps.googleusercontent.com',
            });

            ventana.google = {
              accounts: {
                id: {
                  initialize(/** @type {OpcionesGoogle} */ opciones) {
                    ventana.__googleCallback = opciones.callback;
                  },
                  prompt() {
                    // Simular respuesta inmediata al abrir el prompt
                    setTimeout(() => {
                      if (ventana.__googleCallback) {
                        ventana.__googleCallback({ credential: tokenMock });
                      }
                    }, 50);
                  },
                  cancel() {},
                },
              },
            };
          });

          // Interceptar el SDK de Google Identity Services para que nunca dependa de red externa
          await context.route('https://accounts.google.com/**', async (route) => {
            await route.fulfill({
              contentType: 'application/javascript',
              body: `
globalThis.google = {
  accounts: {
    id: {
      initialize(opciones) {
        globalThis.__googleCallback = opciones.callback;
      },
      prompt(handler) {
        setTimeout(() => {
          if (globalThis.__googleCallback) {
            globalThis.__googleCallback({ credential: '${'t'.repeat(120)}' });
          }
        }, 50);
      },
      cancel() {},
    },
  },
};
`,
            });
          });

          await context.route('**/nu-config.js', async (route) => {
            await route.fulfill({
              contentType: 'application/javascript',
              body: `globalThis.NUCLEO_CONFIG = Object.freeze({ apiOrigin: '', fcm: false, googleClientId: '123456789-google.apps.googleusercontent.com' });`,
            });
          });

          let peticionGoogleRecibida = false;
          await context.route('**/api/v1/auth/google', async (route) => {
            peticionGoogleRecibida = true;
            const cuerpo = route.request().postDataJSON();
            assert.equal(cuerpo.id_token, 't'.repeat(120));
            await route.fulfill({
              status: 200,
              contentType: 'application/json',
              headers: {
                'Set-Cookie':
                  'refresh_token=refresh_cookie_valido; Path=/api/v1/auth; HttpOnly; SameSite=Lax',
              },
              body: JSON.stringify({
                access_token: 'a'.repeat(120),
                token_type: 'Bearer',
                expires_in: 900,
              }),
            });
          });

          await context.route('**/api/v1/sync/**', async (route) => {
            await route.fulfill({
              status: 200,
              contentType: 'application/json',
              body: JSON.stringify({ cursor: 'cursor_inicial', cambios: [] }),
            });
          });

          // Mock de /me y /empresa/suscripcion para que la sesión se confirme tras iniciar
          const empresaId = '0199ab00-0000-7000-8000-000000000001';
          await context.route('**/api/v1/me', async (route) => {
            await route.fulfill({
              status: 200,
              contentType: 'application/json',
              body: JSON.stringify({
                usuario: {
                  id: '0199ab00-0000-7000-8000-000000000002',
                  correo: 'google_user@ejemplo.invalid',
                  nombre: 'Usuario Google',
                  telefono: null,
                  idioma: 'es-MX',
                },
                empresa: {
                  id: empresaId,
                  nombre_comercial: 'Empresa Demo',
                  zona_horaria: 'America/Mexico_City',
                  moneda: 'MXN',
                  permite_stock_negativo: true,
                },
                membresia: {
                  id: '0199ab00-0000-7000-8000-000000000003',
                  rol: 'dueno',
                  alcance_datos: 'todos',
                },
                permisos: [{ clave: 'clientes.ver', alcance: 'todos' }],
              }),
            });
          });

          await context.route('**/api/v1/empresa/suscripcion', async (route) => {
            await route.fulfill({
              status: 200,
              contentType: 'application/json',
              body: JSON.stringify({
                suscripcion: {
                  id: '0199ab00-0000-7000-8000-000000000004',
                  empresa_id: empresaId,
                  estado: 'activa',
                  periodicidad: 'mensual',
                  inicio_en: '2026-10-16T18:00:00Z',
                  periodo_actual_fin: null,
                  gracia_hasta: null,
                  cancelar_al_final: false,
                },
                estado_efectivo: 'activa',
                modo: 'escritura',
                plan: {
                  id: '0199ab00-0000-7000-8000-000000000005',
                  clave: 'gratis',
                  nombre: 'Gratis',
                  precio_mensual_mxn: '0.00',
                  precio_anual_mxn: '0.00',
                },
                capacidades: ['crm'],
                limites: {
                  usuarios: { maximo: 1, usado: '1' },
                  clientes: { maximo: 30, usado: '0' },
                  productos: { maximo: 30, usado: '0' },
                  archivos_mb: { maximo: 50, usado: '0' },
                },
              }),
            });
          });

          const page = await context.newPage();
          await page.goto(`${servidor.origen}/acceso`);
          await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();

          const botonGoogle = page.getByRole('button', {
            name: 'Continuar con Google',
          });
          await expect(botonGoogle).toBeVisible();

          // Comprobar accesibilidad con axe-core
          const analisis = await new AxeBuilder({ page }).analyze();
          const violacionesGraves = analisis.violations.filter(
            (v) => v.impact === 'serious' || v.impact === 'critical',
          );
          assert.equal(
            violacionesGraves.length,
            0,
            `Violaciones de accesibilidad encontradas: ${JSON.stringify(violacionesGraves, null, 2)}`,
          );

          // Tomar captura obligatoria
          const rutaCaptura = path.join(capturasDir, `login-google-${width}-${colorScheme}.png`);
          await page.screenshot({ path: rutaCaptura, fullPage: true });

          // Probar clic en botón y confirmación de sesión
          await botonGoogle.click();
          await page.waitForURL('**/inicio', { timeout: 10_000 });
          assert.equal(peticionGoogleRecibida, true);

          await context.close();
        }
      }
    } finally {
      await navegador.close();
      await servidor.cerrar();
    }
  },
);
