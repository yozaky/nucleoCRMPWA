import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';

const origen = new URL(process.argv[2] ?? 'http://127.0.0.1:8787');
const capturas = process.argv[3];
if (capturas) await mkdir(capturas, { recursive: true });

const rutas = [
  { ruta: '/acceso', destino: '/acceso', titulo: 'Iniciar sesión', nombre: 'acceso' },
  { ruta: '/inicio', destino: '/acceso', titulo: 'Iniciar sesión', nombre: 'inicio' },
  {
    ruta: '/acceso/olvide-password',
    destino: '/acceso/olvide-password',
    titulo: 'Recuperar contraseña',
    nombre: 'recuperar',
  },
  {
    ruta: '/acceso/restablecer',
    destino: '/acceso/restablecer',
    titulo: 'Restablecer contraseña',
    nombre: 'restablecer',
  },
];
const edge = path.join(
  process.env['PROGRAMFILES(X86)'] ?? '',
  'Microsoft/Edge/Application/msedge.exe',
);
const browser = await chromium.launch({
  headless: true,
  ...(existsSync(edge) ? { channel: 'msedge' } : {}),
});

try {
  for (const { ruta, destino, titulo, nombre } of rutas) {
    const contexto = await browser.newContext({ serviceWorkers: 'block' });
    try {
      const pagina = await contexto.newPage();
      const respuesta = await pagina.goto(new URL(ruta, origen).href);
      assert.equal(respuesta?.status(), 200, ruta);
      assert.match(respuesta?.headers()['content-type'] ?? '', /^text\/html\b/);
      await expect(pagina).toHaveURL(new URL(destino, origen).href);
      await expect(pagina.getByRole('heading', { name: titulo, exact: true })).toBeVisible();
      if (capturas)
        await pagina.screenshot({
          path: path.join(capturas, `${nombre}.png`),
          animations: 'disabled',
        });
      console.log(`${ruta}: HTTP 200, ${titulo}.`);
    } finally {
      await contexto.close();
    }
  }
  const manifiesto = await fetch(new URL('/manifest.webmanifest', origen));
  assert.equal(manifiesto.status, 200);
  assert.equal((await manifiesto.json()).display, 'standalone');
  const salud = await fetch(new URL('/api/v1/health', origen));
  assert.equal(salud.status, 200);
  assert.equal((await salud.json()).estado, 'ok');
  console.log('El manifiesto y la API de salud también respondieron con HTTP 200.');
} finally {
  await browser.close();
}
