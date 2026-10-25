import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import path from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { test } from 'node:test';
import { stripVTControlCharacters } from 'node:util';
import { chromium, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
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
    let origenEsperado = app.get(ConfigService).get('APP_ORIGIN');
    const aislado = process.argv.includes('--aislado');
    const capturar = process.argv.includes('--capturas');
    const temporales = path.join(RAIZ_REPOSITORIO, 'tmp');
    const capturas = path.join(RAIZ_REPOSITORIO, 'docs/capturas/T2.1d2');
    /** @type {string|undefined} */ let temporal;
    // El modo aislado comprueba primero el origen original y cambia solo los puertos de prueba.
    assert.equal(argumentos[argumentos.indexOf('--host') + 1], new URL(origenEsperado).hostname);
    assert.equal(argumentos[argumentos.indexOf('--port') + 1], new URL(origenEsperado).port);
    /** @type {Awaited<ReturnType<typeof servirAppPrueba>>|undefined} */ let proxy;
    /** @type {import('node:child_process').ChildProcess|undefined} */ let servidor;
    /** @type {import('@playwright/test').Browser|undefined} */ let navegador;
    try {
      // El proxy fijo apunta exclusivamente a la API aislada de nucleo_test del fixture.
      // Los puertos 3000 y 8100 deben estar libres antes de ejecutar esta prueba.
      proxy = await servirAppPrueba(origen, aislado ? {} : { puerto: 3000 });
      if (aislado) {
        await mkdir(temporales, { recursive: true });
        temporal = await mkdtemp(path.join(temporales, 'desarrollo-'));
        const archivoProxy = path.join(temporal, 'proxy.json');
        await writeFile(
          archivoProxy,
          JSON.stringify({
            '/api/**': { target: proxy.origen, secure: false, changeOrigin: false },
          }),
        );
        const reserva = createServer();
        await new Promise((resolve, reject) => {
          reserva.once('error', reject);
          reserva.listen(0, 'localhost', () => resolve(undefined));
        });
        const direccion = reserva.address();
        assert.ok(direccion && typeof direccion !== 'string');
        const puerto = direccion.port;
        await new Promise((resolve) => reserva.close(() => resolve(undefined)));
        argumentos[argumentos.indexOf('--port') + 1] = String(puerto);
        argumentos.push('--proxy-config', archivoProxy);
      }
      if (capturar) await mkdir(capturas, { recursive: true });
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
      if (aislado) {
        assert.equal(new URL(anunciado).hostname, new URL(origenEsperado).hostname);
        origenEsperado = anunciado;
        app.get(ConfigService).set('APP_ORIGIN', anunciado);
      }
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
      await contexto.addInitScript(() => {
        // Solo falla el almacenamiento del contexto sintético de esta prueba.
        const original = globalThis.IDBFactory.prototype.open;
        Object.defineProperty(globalThis, '__bloquearAlmacen', {
          value: new URL(globalThis.location.href).searchParams.has('prueba-almacen'),
          writable: true,
        });
        /** @this {IDBFactory} @param {string} nombre @param {number} [version] */
        function abrir(nombre, version) {
          if (nombre === 'nu-datos' && Reflect.get(globalThis, '__bloquearAlmacen'))
            throw new DOMException('Fallo sintético de almacenamiento', 'SecurityError');
          return original.call(this, nombre, version);
        }
        globalThis.IDBFactory.prototype.open = abrir;
      });
      const pagina = await contexto.newPage();
      /** @type {string[]} */ const errores = [];
      /** @type {string[]} */ const dependenciasViejas = [];
      let logins = 0;
      pagina.on('request', (r) => {
        if (r.url().endsWith('/auth/login')) logins++;
        if (/\/vite\/deps\/shared(?:[._]|\/)/.test(r.url())) dependenciasViejas.push(r.url());
      });
      pagina.on('pageerror', (error) => errores.push(error.message));
      const primera = pagina.waitForResponse(
        (r) => r.url().endsWith('/auth/refresh') && r.request().method() === 'POST',
      );
      await pagina.goto(anunciado + '/acceso?prueba-almacen');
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
      await expect(pagina.locator('nu-login p[role="alert"]')).toContainText(
        'apertura/SecurityError',
      );
      assert.equal(logins, 0, 'El almacenamiento bloqueado debe impedir enviar el login.');
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of [
          [375, 812],
          [768, 1024],
          [1280, 800],
        ]) {
          assert.ok(width && height);
          await pagina.setViewportSize({ width, height });
          await pagina.emulateMedia({ colorScheme: tema });
          await pagina.evaluate(async () => {
            await globalThis.document.fonts.ready;
            for (const animacion of globalThis.document.getAnimations())
              if (Number.isFinite(animacion.effect?.getComputedTiming().endTime))
                animacion.finish();
            await new Promise((resolve) =>
              globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(resolve)),
            );
          });
          const axe = await new AxeBuilder({ page: pagina })
            .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
            .analyze();
          assert.deepEqual(
            axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
            [],
          );
          assert.equal(
            await pagina.evaluate(
              () => globalThis.document.documentElement.scrollWidth > globalThis.innerWidth,
            ),
            false,
          );
          if (capturar)
            await pagina.screenshot({
              path: path.join(
                capturas,
                `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}.png`,
              ),
            });
        }
      await pagina.evaluate(() => Reflect.set(globalThis, '__bloquearAlmacen', false));
      await pagina.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
      await expect(pagina.getByRole('heading', { name: 'Inicio', exact: true })).toBeVisible();
      assert.equal(logins, 1);
      assert.deepEqual(
        dependenciasViejas,
        [],
        'shared debe compilarse con la app y no reutilizar la copia optimizada.',
      );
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
      if (servidor && servidor.exitCode === null && servidor.signalCode === null) {
        const terminado = once(servidor, 'exit');
        servidor.kill('SIGTERM');
        await terminado;
      }
      await proxy?.cerrar();
      if (temporal) {
        assert.equal(path.dirname(temporal), temporales);
        assert.ok(path.basename(temporal).startsWith('desarrollo-'));
        await rm(temporal, { recursive: true, force: true });
      }
    }
  },
);
