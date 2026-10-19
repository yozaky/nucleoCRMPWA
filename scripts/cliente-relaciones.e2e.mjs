import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium, expect } from '@playwright/test';
import {
  authAccesoRespuestaSchema,
  clienteEtiquetaSchema,
  syncPushEntradaSchema,
} from '../packages/shared/dist/index.js';
import {
  app,
  cliente,
  ConfigService,
  cuentaVerificada,
  empresaDelCorreo,
  origen,
  post,
} from './auth-fixture.mjs';
import { servirAppPrueba } from './servidor-app-prueba.mjs';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const ejecutar = promisify(execFile);
/** @template T @param {string} empresa @param {()=>Promise<T>} accion */
async function enEmpresa(empresa, accion) {
  await cliente.query('BEGIN');
  try {
    await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [empresa]);
    const resultado = await accion();
    await cliente.query('COMMIT');
    return resultado;
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  }
}

test(
  'relaciones offline, convergencia de UUID, respuesta perdida, baja y reactivación reales',
  { timeout: 300_000 },
  async () => {
    const temporales = path.join(raiz, 'tmp/pwa');
    await mkdir(temporales, { recursive: true });
    const temporal = await mkdtemp(path.join(temporales, 'relaciones-real-'));
    const capturas = path.join(raiz, 'docs/capturas/T4.2d4c');
    await mkdir(capturas, { recursive: true });
    /** @type {Awaited<ReturnType<typeof servirAppPrueba>>|undefined} */ let servidor;
    /** @type {import('@playwright/test').Browser|undefined} */ let navegador;
    try {
      for (const archivo of await readdir(path.join(raiz, 'apps/app/www')))
        if (archivo.endsWith('.js'))
          assert.equal(
            (await readFile(path.join(raiz, 'apps/app/www', archivo), 'utf8')).includes(
              'Prueba real de relaciones',
            ),
            false,
          );
      await ejecutar(
        process.execPath,
        [
          path.join(raiz, 'apps/app/node_modules/@angular/cli/bin/ng.js'),
          'build',
          '--configuration',
          'development',
          '--aot',
          '--delete-output-path=false',
          '--output-path',
          temporal,
        ],
        { cwd: path.join(raiz, 'apps/app'), maxBuffer: 4 * 1024 * 1024 },
      );
      const build = existsSync(path.join(temporal, 'index.html'))
        ? temporal
        : path.join(temporal, 'browser');
      servidor = await servirAppPrueba(origen, { directorio: () => build });
      app.get(ConfigService).set('APP_ORIGIN', servidor.origen);
      const cuenta = await cuentaVerificada();
      const identidad = await empresaDelCorreo(cuenta.correo);
      assert.ok(identidad);
      const login = await post(
        'login',
        { correo: cuenta.correo, password: cuenta.password },
        { 'X-Client': 'native' },
      );
      assert.equal(login.status, 200);
      const acceso = authAccesoRespuestaSchema.parse(await login.json());
      const edge = path.join(
        process.env['PROGRAMFILES(X86)'] ?? '',
        'Microsoft/Edge/Application/msedge.exe',
      );
      navegador = await chromium.launch({
        headless: true,
        ...(existsSync(edge) ? { channel: 'msedge' } : {}),
      });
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
          /** @type {string[]} */ const errores = [];
          contexto.on('page', (p) => p.on('pageerror', (error) => errores.push(error.message)));
          /** @type {Array<{operaciones: import('../packages/shared/dist/index.js').OperacionPush[]}>} */ const envios =
            [];
          contexto.on('request', (r) => {
            if (new URL(r.url()).pathname === '/api/v1/sync/push')
              envios.push(syncPushEntradaSchema.parse(r.postDataJSON()));
          });
          const pagina = await contexto.newPage();
          await pagina.goto(`${servidor.origen}/acceso`);
          await pagina
            .getByLabel('Correo electrónico', { exact: true })
            .filter({ visible: true })
            .fill(cuenta.correo);
          await pagina
            .getByLabel('Contraseña', { exact: true })
            .filter({ visible: true })
            .fill(cuenta.password);
          await pagina.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
          await expect(pagina.getByRole('heading', { name: 'Inicio', exact: true })).toBeVisible();
          await pagina.goto(`${servidor.origen}/dev/relaciones`);
          const alDia = () =>
            expect(pagina.getByText('Sincronización al día.', { exact: true })).toBeVisible({
              timeout: 20_000,
            });
          await alDia();
          const nombre = `Cliente sintético ${width} ${colorScheme === 'light' ? 'claro' : 'oscuro'}`;
          await contexto.setOffline(true);
          await pagina.getByLabel('Nombre sintético', { exact: true }).fill(nombre);
          await pagina
            .getByRole('button', { name: 'Crear cliente y relaciones', exact: true })
            .click();
          await expect(
            pagina.getByText(/Pendiente de enviar/).filter({ visible: true }),
          ).toHaveCount(4);
          assert.equal(envios.length, 0);
          await pagina.screenshot({
            path: path.join(capturas, `relaciones-${width}-${colorScheme}.png`),
            animations: 'disabled',
          });
          assert.equal(
            await pagina.evaluate(
              () => globalThis.document.documentElement.scrollWidth > globalThis.innerWidth,
            ),
            false,
          );
          await contexto.setOffline(false);
          await alDia();
          const ids = await enEmpresa(identidad.id, async () => {
            const r = await cliente.query(
              'SELECT c.id::text cliente,e.id::text etiqueta FROM cliente c CROSS JOIN etiqueta e WHERE c.empresa_id=$1 AND e.empresa_id=$1 AND c.nombre=$2 AND e.nombre=$3',
              [identidad.id, nombre, `Etiqueta ${nombre}`],
            );
            assert.equal(r.rowCount, 1);
            return /** @type {{cliente:string,etiqueta:string}} */ (r.rows[0]);
          });
          await enEmpresa(identidad.id, async () => {
            const contactos = await cliente.query(
              'SELECT whatsapp FROM contacto WHERE empresa_id=$1 AND cliente_id=$2',
              [identidad.id, ids.cliente],
            );
            assert.deepEqual(contactos.rows, [{ whatsapp: '+525512345678' }]);
            const direcciones = await cliente.query(
              'SELECT cp,num_exterior FROM direccion WHERE empresa_id=$1 AND cliente_id=$2',
              [identidad.id, ids.cliente],
            );
            assert.deepEqual(direcciones.rows, [{ cp: '00123', num_exterior: 'S/N' }]);
          });
          await contexto.setOffline(true);
          await pagina.getByRole('button', { name: 'Asignar etiqueta', exact: true }).click();
          await expect(
            pagina
              .getByText(`Etiqueta asignada a ${nombre}`, { exact: true })
              .filter({ visible: true }),
          ).toBeVisible();
          await pagina.getByRole('button', { name: 'Retirar etiqueta', exact: true }).click();
          await pagina
            .getByRole('button', { name: 'Retirar etiqueta del cliente', exact: true })
            .click();
          await expect(
            pagina
              .getByText(`Etiqueta asignada a ${nombre}`, { exact: true })
              .filter({ visible: true }),
          ).toHaveCount(0);
          const rest = await fetch(
            `${origen.replace(/\/auth$/, '')}/clientes/${ids.cliente}/etiquetas`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${acceso.access_token}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ etiqueta_id: ids.etiqueta, version: null }),
            },
          );
          assert.equal(rest.status, 200);
          const oficial = clienteEtiquetaSchema.parse(await rest.json());
          let cortada = false;
          await contexto.route('**/api/v1/sync/push', async (ruta) => {
            const cuerpo = syncPushEntradaSchema.parse(ruta.request().postDataJSON());
            if (
              !cortada &&
              cuerpo.operaciones.some((op) => op.tipo === 'cliente_etiqueta.asignar')
            ) {
              cortada = true;
              const r = await ruta.fetch();
              assert.equal(r.status(), 200);
              await ruta.abort('failed');
            } else await ruta.continue();
          });
          await contexto.setOffline(false);
          await alDia();
          const asignaciones = envios.filter((e) =>
            e.operaciones.some((op) => op.tipo === 'cliente_etiqueta.asignar'),
          );
          assert.equal(asignaciones.length, 2);
          assert.deepEqual(asignaciones[0], asignaciones[1]);
          const propuesta = asignaciones[0]?.operaciones.find(
            (op) => op.tipo === 'cliente_etiqueta.asignar',
          );
          assert.ok(propuesta);
          assert.notEqual(propuesta.entidad_id, oficial.id);
          assert.equal(cortada, true);
          const bajas = envios
            .flatMap((e) => e.operaciones)
            .filter((op) => op.tipo === 'cliente_etiqueta.eliminar');
          assert.equal(bajas.length, 1);
          assert.equal(bajas[0]?.entidad_id, oficial.id);
          await enEmpresa(identidad.id, async () => {
            const r = await cliente.query(
              'SELECT id::text,version,(eliminado_en IS NOT NULL) retirada FROM cliente_etiqueta WHERE empresa_id=$1 AND cliente_id=$2 AND etiqueta_id=$3',
              [identidad.id, ids.cliente, ids.etiqueta],
            );
            assert.deepEqual(r.rows, [{ id: oficial.id, version: 2, retirada: true }]);
          });
          await contexto.setOffline(true);
          await pagina.getByRole('button', { name: 'Reactivar etiqueta', exact: true }).click();
          await expect(
            pagina
              .getByText(`Etiqueta asignada a ${nombre}`, { exact: true })
              .filter({ visible: true }),
          ).toBeVisible();
          await contexto.setOffline(false);
          await alDia();
          await expect(pagina.getByRole('alert')).toHaveCount(0);
          await enEmpresa(identidad.id, async () => {
            const r = await cliente.query(
              'SELECT id::text,version,eliminado_en FROM cliente_etiqueta WHERE empresa_id=$1 AND cliente_id=$2 AND etiqueta_id=$3',
              [identidad.id, ids.cliente, ids.etiqueta],
            );
            assert.deepEqual(r.rows, [{ id: oficial.id, version: 3, eliminado_en: null }]);
            const opIds = [...new Set(envios.flatMap((e) => e.operaciones.map((op) => op.op_id)))];
            const libro = await cliente.query(
              'SELECT count(*)::int cantidad FROM operacion_sync WHERE empresa_id=$1 AND op_id=ANY($2::uuid[])',
              [identidad.id, opIds],
            );
            assert.equal(libro.rows[0].cantidad, 7);
            const auditoria = await cliente.query(
              "SELECT accion FROM bitacora_auditoria WHERE empresa_id=$1 AND entidad_tipo='cliente_etiqueta' AND entidad_id=$2 ORDER BY id",
              [identidad.id, oficial.id],
            );
            assert.deepEqual(
              auditoria.rows.map((f) => f.accion),
              ['crear', 'eliminar', 'actualizar'],
            );
          });
          assert.deepEqual(errores, []);
          await contexto.close();
        }
    } finally {
      await navegador?.close();
      await servidor?.cerrar();
      assert.equal(path.dirname(path.resolve(temporal)), path.resolve(temporales));
      assert.ok(path.basename(temporal).startsWith('relaciones-real-'));
      await rm(temporal, { recursive: true, force: true });
    }
  },
);
