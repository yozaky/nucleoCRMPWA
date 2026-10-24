import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { test } from 'node:test';
import { stripVTControlCharacters } from 'node:util';
import { chromium, expect } from '@playwright/test';
import { app, ConfigService, cuentaVerificada, origen } from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import { servirAppPrueba } from './servidor-app-prueba.mjs';

test(
  'el origen anunciado por dev:app permite renovar y cerrar sesión sin aceptar orígenes ajenos',
  { timeout: 120000 },
  async () => {
    const carpeta = path.join(RAIZ_REPOSITORIO, 'apps/app');
    /** @type {{scripts:{dev:string}}} */
    const paquete = JSON.parse(await readFile(path.join(carpeta, 'package.json'), 'utf8'));
    const argumentos = paquete.scripts.dev.split(/\s+/);
    assert.equal(argumentos.shift(), 'ng');
    // No se sustituye APP_ORIGIN ni se cambia el host/puerto del comando que usa el usuario.
    const origenEsperado = app.get(ConfigService).get('APP_ORIGIN');
    /** @type {Awaited<ReturnType<typeof servirAppPrueba>>|undefined} */ let proxy;
    /** @type {import('node:child_process').ChildProcess|undefined} */ let servidor;
    /** @type {import('@playwright/test').Browser|undefined} */ let navegador;
    try {
      // El proxy fijo apunta exclusivamente a la API aislada de nucleo_test del fixture.
      // Los puertos 3000 y 8100 deben estar libres antes de ejecutar esta prueba.
      proxy = await servirAppPrueba(origen, { puerto: 3000 });
      servidor = spawn(
        process.execPath,
        [path.join(carpeta, 'node_modules/@angular/cli/bin/ng.js'), ...argumentos],
        {
          cwd: carpeta,
          env: { ...process.env, FORCE_COLOR: '0', CI: 'true' },
          stdio: ['ignore', 'pipe', 'pipe'],
        },
      );
      let salida = '';
      /** @param {Buffer} fragmento */ const registrar = (fragmento) => {
        salida = (salida + fragmento.toString()).slice(-64000);
      };
      servidor.stdout?.on('data', registrar);
      servidor.stderr?.on('data', registrar);
      /** @type {number|undefined} */ let codigo;
      servidor.once('exit', (valor) => {
        codigo = valor ?? 1;
      });
      let anunciado = '';
      const plazo = Date.now() + 90000;
      while (Date.now() < plazo) {
        assert.equal(
          codigo,
          undefined,
          'El servidor Angular terminó antes de anunciar su dirección.',
        );
        const limpia = stripVTControlCharacters(salida);
        anunciado = limpia.match(/Local:\s+(http:\/\/[^\s/]+:\d+)/)?.[1] ?? '';
        if (anunciado) break;
        await esperar(200);
      }
      assert.ok(anunciado, 'El servidor Angular debe anunciar su dirección local.');
      assert.equal(
        anunciado,
        origenEsperado,
        'La dirección anunciada debe coincidir con APP_ORIGIN.',
      );
      const datos = await cuentaVerificada();
      const edge = path.join(
        process.env['PROGRAMFILES(X86)'] ?? '',
        'Microsoft/Edge/Application/msedge.exe',
      );
      navegador = await chromium.launch({
        headless: true,
        ...(existsSync(edge) ? { channel: 'msedge' } : {}),
      });
      const contexto = await navegador.newContext({
        serviceWorkers: 'block',
        reducedMotion: 'reduce',
      });
      const pagina = await contexto.newPage();
      /** @type {string[]} */ const errores = [];
      pagina.on('pageerror', (error) => errores.push(error.message));
      const primera = pagina.waitForResponse(
        (r) => r.url().endsWith('/auth/refresh') && r.request().method() === 'POST',
      );
      await pagina.goto(anunciado + '/acceso');
      const sinCookie = await primera;
      assert.equal(sinCookie.status(), 401);
      assert.equal((await sinCookie.request().allHeaders())['origin'], origenEsperado);
      await pagina
        .getByLabel('Correo electrónico', { exact: true })
        .filter({ visible: true })
        .fill(datos.correo);
      await pagina
        .getByLabel('Contraseña', { exact: true })
        .filter({ visible: true })
        .fill(datos.password);
      await pagina.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
      await expect(pagina.getByRole('heading', { name: 'Inicio', exact: true })).toBeVisible();
      const cookie = (await contexto.cookies()).find((c) => c.name === 'nucleo_refresh');
      assert.ok(cookie?.httpOnly);
      for (const origenAjeno of [
        'http://127.0.0.1:8100',
        'https://ajeno.example.invalid',
        undefined,
      ]) {
        const r = await contexto.request.post(anunciado + '/api/v1/auth/refresh', {
          data: {},
          ...(origenAjeno ? { headers: { Origin: origenAjeno } } : {}),
        });
        assert.equal(r.status(), 403);
        assert.equal(r.headers()['set-cookie'], undefined);
      }
      const renovacion = pagina.waitForResponse(
        (r) => r.url().endsWith('/auth/refresh') && r.request().method() === 'POST',
      );
      await pagina.reload();
      assert.equal((await renovacion).status(), 200);
      await expect(pagina.getByRole('heading', { name: 'Inicio', exact: true })).toBeVisible();
      const rotada = (await contexto.cookies()).find((c) => c.name === 'nucleo_refresh');
      assert.ok(rotada?.httpOnly && rotada.value !== cookie.value);
      await pagina.goto(anunciado + '/clientes');
      await expect(pagina.getByRole('heading', { name: 'Clientes', exact: true })).toBeVisible();
      const cierre = await pagina.evaluate(async () => {
        const r = await fetch('/api/v1/auth/logout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
          credentials: 'include',
        });
        return r.status;
      });
      assert.equal(cierre, 200);
      assert.equal(
        (await contexto.cookies()).some((c) => c.name === 'nucleo_refresh'),
        false,
      );
      assert.deepEqual(errores, []);
    } finally {
      await navegador?.close();
      if (servidor && servidor.exitCode === null) {
        const terminado = once(servidor, 'exit');
        servidor.kill('SIGTERM');
        await terminado;
      }
      await proxy?.cerrar();
    }
  },
);
