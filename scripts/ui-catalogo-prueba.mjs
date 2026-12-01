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
export { cliente };
/** @template T @param {string} empresa @param {()=>Promise<T>} accion */
export async function enEmpresa(empresa, accion) {
  await cliente.query('BEGIN');
  try {
    await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [empresa]);
    const r = await accion();
    await cliente.query('COMMIT');
    return r;
  } catch (e) {
    await cliente.query('ROLLBACK');
    throw e;
  }
}
/** @param {number} width @param {number} height @param {'light'|'dark'} colorScheme @param {'dueno'|'vendedor'|'caja_almacen'|'contador'} rol @param {'gratis'|'inicio'|'negocio'|'crece'} plan @param {{serviceWorkers?: 'allow'|'block',cortarRespuestaApi?: (ruta: string, codigo: number, datosSync?: unknown)=>boolean | Promise<boolean>}} opciones */
export async function abrirCatalogo(
  width,
  height,
  colorScheme,
  rol = 'dueno',
  plan = 'gratis',
  opciones = {},
) {
  const datos = await cuentaVerificada();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  if (plan !== 'gratis')
    await enEmpresa(cuenta.id, () =>
      cliente.query(
        'UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave=$2) WHERE empresa_id=$1',
        [cuenta.id, plan],
      ),
    );
  if (rol !== 'dueno')
    await enEmpresa(cuenta.id, async () => {
      if (rol === 'contador')
        await cliente.query(
          "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='negocio') WHERE empresa_id=$1",
          [cuenta.id],
        );
      await cliente.query(
        'UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave=$2) WHERE id=$1',
        [cuenta.membresia_id, rol],
      );
    });
  const servidor = await servirAppPrueba(
    origen,
    opciones.cortarRespuestaApi ? { cortarRespuestaApi: opciones.cortarRespuestaApi } : {},
  );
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
      serviceWorkers: opciones.serviceWorkers ?? 'block',
      reducedMotion: 'reduce',
    });
    await contexto.addInitScript(() => {
      try {
        globalThis.localStorage.setItem('nu_guia_completada', '1');
      } catch (_e) {
        void _e;
      }
    });
    const pagina = await contexto.newPage();
    await pagina.goto(`${servidor.origen}/acceso`);
    await pagina.getByLabel('Correo electrónico', { exact: true }).fill(datos.correo);
    await pagina.getByLabel('Contraseña', { exact: true }).fill(datos.password);
    await pagina.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
    await expect(pagina.getByRole('heading', { name: 'Inicio', exact: true })).toBeVisible();
    await pagina.goto(`${servidor.origen}/productos`);
    await expect(pagina.locator('nu-productos').getByRole('status')).toHaveText(
      '0 productos encontrados',
    );
    await pagina.waitForLoadState('networkidle');
    if (opciones.serviceWorkers === 'allow') {
      await pagina.evaluate(async () => {
        await globalThis.navigator.serviceWorker.ready;
      });
      await pagina.waitForFunction(() => globalThis.navigator.serviceWorker.controller !== null);
    }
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
/** @param {import('@playwright/test').Page} pagina @param {string} selector @param {string} tarea @param {string} nombre @param {boolean} desdeInicio */
export async function revisarCatalogo(pagina, selector, tarea, nombre, desdeInicio = false) {
  const panel = pagina.locator(selector).filter({ visible: true });
  if (desdeInicio) {
    await panel
      .locator('ion-content')
      .first()
      .evaluate((el) =>
        /** @type {HTMLElement & {scrollToTop: (duracion: number) => Promise<void>}} */ (
          el
        ).scrollToTop(0),
      );
  } else {
    const enlace = panel.getByRole('link').first();
    if (await enlace.count()) await enlace.scrollIntoViewIfNeeded();
    else
      await panel
        .getByRole('heading')
        .first()
        .evaluate((el) => el.scrollIntoView({ block: 'start' }));
  }
  if (process.argv.includes('--capturas')) {
    const destino = path.join(RAIZ_REPOSITORIO, 'docs/capturas', tarea);
    await mkdir(destino, { recursive: true });
    await pagina.screenshot({ path: path.join(destino, `${nombre}.png`), animations: 'disabled' });
  }
  assert.equal(
    await pagina.evaluate(
      () => globalThis.document.documentElement.scrollWidth > globalThis.innerWidth,
    ),
    false,
  );
  const analisis = await new AxeBuilder({ page: pagina })
    .include(selector)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  assert.deepEqual(
    analisis.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => ({
        id: v.id,
        nodos: v.nodes.map((n) => ({ selector: n.target, detalle: n.failureSummary })),
      })),
    [],
  );
}
