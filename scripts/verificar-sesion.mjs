import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import {
  authMeRespuestaSchema,
  empresaSuscripcionRespuestaSchema,
} from '../packages/shared/dist/index.js';

const origen = 'http://localhost:8100';
const capturar = process.argv.includes('--capturas');
const destino = fileURLToPath(new URL('../docs/capturas/T2.5/', import.meta.url));
if (capturar) await mkdir(destino, { recursive: true });
const empresaId = '019a0000-0000-7000-8000-000000000002';
const perfil = authMeRespuestaSchema.parse({
  usuario: {
    id: '019a0000-0000-7000-8000-000000000001',
    nombre: 'Persona sintética',
    correo: 'sesion@example.invalid',
    telefono: null,
    idioma: 'es-MX',
  },
  empresa: {
    id: empresaId,
    nombre_comercial: 'Comercial sintética',
    zona_horaria: 'America/Mexico_City',
    moneda: 'MXN',
    permite_stock_negativo: false,
  },
  membresia: { id: '019a0000-0000-7000-8000-000000000003', rol: 'dueno', alcance_datos: 'todos' },
  permisos: [{ clave: 'clientes.ver', alcance: 'todos' }],
});
const suscripcion = empresaSuscripcionRespuestaSchema.parse({
  suscripcion: {
    id: '019a0000-0000-7000-8000-000000000004',
    empresa_id: empresaId,
    estado: 'activa',
    periodicidad: 'mensual',
    inicio_en: '2026-10-01T00:00:00.000Z',
    periodo_actual_fin: '2026-11-01T00:00:00.000Z',
    gracia_hasta: null,
    cancelar_al_final: false,
  },
  estado_efectivo: 'activa',
  modo: 'escritura',
  capacidades: ['crm'],
  plan: {
    id: '019a0000-0000-7000-8000-000000000005',
    clave: 'gratis',
    nombre: 'Plan sintético',
    precio_mensual_mxn: '0.00',
    precio_anual_mxn: '0.00',
  },
  limites: {
    usuarios: { usado: '1', maximo: 1 },
    clientes: { usado: '0', maximo: 30 },
    productos: { usado: '0', maximo: 30 },
    archivos_mb: { usado: '0', maximo: 50 },
  },
});
const edge = path.join(
  process.env['PROGRAMFILES(X86)'] ?? '',
  'Microsoft/Edge/Application/msedge.exe',
);
const navegador = await chromium.launch({
  headless: true,
  ...(existsSync(edge) ? { channel: 'msedge' } : {}),
});
/** @type {string[]} */
const errores = [];

/** @param {import('@playwright/test').BrowserContext} contexto @param {boolean} [activa] */
async function simularApi(contexto, activa = true) {
  const estado = { refresh: 0, rechazarUnaVez: false };
  const token = () => String(estado.refresh).padStart(120, 'a');
  await contexto.route('**/api/v1/**', async (ruta) => {
    const peticion = ruta.request();
    assert.equal(peticion.headers()['x-app-version'], '0.0.0');
    const pathname = new URL(peticion.url()).pathname;
    const noAutenticado = () =>
      ruta.fulfill({
        status: 401,
        json: {
          type: 'about:blank',
          title: 'Sesión requerida',
          status: 401,
          code: 'NO_AUTENTICADO',
          detail: 'Inicia sesión para continuar.',
        },
      });
    if (pathname === '/api/v1/auth/refresh') {
      estado.refresh++;
      assert.deepEqual(peticion.postDataJSON(), {});
      assert.equal(peticion.headers()['authorization'], undefined);
      if (!activa) return noAutenticado();
      return ruta.fulfill({
        json: { access_token: token(), token_type: 'Bearer', expires_in: 900 },
      });
    }
    if (!activa || peticion.headers()['authorization'] !== `Bearer ${token()}`)
      return noAutenticado();
    if (pathname === '/api/v1/me' && estado.rechazarUnaVez) {
      estado.rechazarUnaVez = false;
      return noAutenticado();
    }
    if (pathname === '/api/v1/me') return ruta.fulfill({ json: perfil });
    if (pathname === '/api/v1/empresa/suscripcion') return ruta.fulfill({ json: suscripcion });
    return ruta.fulfill({
      status: 404,
      json: {
        type: 'about:blank',
        title: 'No disponible',
        status: 404,
        code: 'NO_ENCONTRADO',
        detail: 'El registro no está disponible.',
      },
    });
  });
  return estado;
}

try {
  for (const tema of ['claro', 'oscuro']) {
    for (const [width, height] of [
      [375, 812],
      [768, 1024],
      [1280, 800],
    ]) {
      assert.ok(width && height);
      const contexto = await navegador.newContext({
        viewport: { width, height },
        colorScheme: tema === 'oscuro' ? 'dark' : 'light',
        reducedMotion: 'reduce',
      });
      const api = await simularApi(contexto);
      const pagina = await contexto.newPage();
      pagina.on('pageerror', (error) => errores.push(error.message));
      await pagina.goto(`${origen}/dev/http`, { waitUntil: 'networkidle' });
      await expect(pagina.getByRole('heading', { name: 'Conexión y sesión' })).toBeVisible();
      await expect(pagina.getByRole('main')).toHaveCount(1);
      assert.equal(api.refresh, 1);
      for (const [boton, mensaje, nombre] of [
        [
          'Mostrar conflicto',
          'El registro cambió. Actualiza los datos antes de volver a guardar.',
          'conflicto',
        ],
        ['Mostrar actualización', 'Actualiza la aplicación para continuar.', 'actualizacion'],
      ]) {
        assert.ok(boton && mensaje && nombre);
        await pagina.getByRole('button', { name: boton, exact: true }).click();
        const toast = pagina.locator('ion-toast');
        await expect(toast.getByText(mensaje, { exact: true })).toBeVisible();
        await expect(toast.getByRole('button', { name: 'Cerrar', exact: true })).toBeVisible();
        await expect(toast.locator('[aria-live="polite"]')).toHaveCount(1);
        if (capturar)
          await pagina.screenshot({
            path: path.join(destino, `${nombre}-${tema}-${width}x${height}.png`),
          });
        const caja = await toast.getByRole('button', { name: 'Cerrar', exact: true }).boundingBox();
        assert.ok(caja && caja.height >= 44);
        const colores = await toast
          .getByRole('button', { name: 'Cerrar', exact: true })
          .evaluate((elemento) => {
            const muestra = globalThis.document.createElement('span');
            muestra.style.color = 'var(--nu-primary)';
            elemento.append(muestra);
            const esperado = globalThis.getComputedStyle(muestra).color;
            muestra.remove();
            return { actual: globalThis.getComputedStyle(elemento).color, esperado };
          });
        assert.equal(colores.actual, colores.esperado);
        await pagina.keyboard.press('Tab');
        const cerrar = toast.getByRole('button', { name: 'Cerrar', exact: true });
        await cerrar.focus();
        await expect(cerrar).toBeFocused();
        await expect(cerrar).toHaveCSS('outline-width', '2px');
        await pagina.keyboard.press('Enter');
        await expect(pagina.locator('ion-toast')).toHaveCount(0);
      }
      await contexto.close();
    }
  }
  const contexto = await navegador.newContext({ reducedMotion: 'reduce' });
  const api = await simularApi(contexto);
  const a = await contexto.newPage();
  const b = await contexto.newPage();
  for (const pagina of [a, b]) pagina.on('pageerror', (error) => errores.push(error.message));
  await a.goto(`${origen}/dev/http`, { waitUntil: 'networkidle' });
  await b.goto(`${origen}/dev/http`, { waitUntil: 'networkidle' });
  assert.equal(api.refresh, 1, 'La segunda pestaña debe reutilizar la sesión en memoria.');
  api.rechazarUnaVez = true;
  await Promise.all([
    a.getByRole('button', { name: 'Consultar acceso', exact: true }).click(),
    b.getByRole('button', { name: 'Consultar acceso', exact: true }).click(),
  ]);
  for (const pagina of [a, b]) {
    await expect(pagina.getByText('Acceso consultado.', { exact: true })).toBeVisible();
    const almacenamiento = await pagina.evaluate(() => ({
      local: { ...globalThis.localStorage },
      sesion: { ...globalThis.sessionStorage },
    }));
    assert.ok(!JSON.stringify(almacenamiento).includes('access_token'));
    assert.ok(!JSON.stringify(almacenamiento).includes('refresh_token'));
  }
  assert.equal(api.refresh, 2, 'El 401 debe producir una sola renovación compartida.');
  await a.goto(`${origen}/clientes`, { waitUntil: 'networkidle' });
  await expect(a.getByRole('heading', { name: 'Clientes', exact: true })).toBeVisible();
  await contexto.close();
  const publico = await navegador.newContext();
  await simularApi(publico, false);
  const pagina = await publico.newPage();
  await pagina.goto(`${origen}/clientes`, { waitUntil: 'networkidle' });
  await expect(pagina).toHaveURL(`${origen}/acceso`);
  await expect(pagina.getByRole('heading', { name: 'Iniciar sesión', exact: true })).toBeVisible();
  await expect(pagina.locator('ion-toast')).toHaveCount(0);
  await publico.close();
  assert.deepEqual(errores, []);
  process.stdout.write(
    'Sesión, dos pestañas, renovación única, acceso público y avisos en seis vistas: correctos.\n',
  );
} finally {
  await navegador.close();
}
