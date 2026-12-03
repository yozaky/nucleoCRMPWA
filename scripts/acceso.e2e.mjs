import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { chromium, expect } from '@playwright/test';
import {
  app,
  cliente,
  ConfigService,
  correos,
  empresaDelCorreo,
  entrada,
  origen as origenApi,
  tokenDelCorreo,
} from './auth-fixture.mjs';
import { servirAppPrueba } from './servidor-app-prueba.mjs';

/** Comprueba la activación con datos del API; nunca lee credenciales.
 * @param {import('@playwright/test').Page} pagina @param {string} empresa
 */
async function esperarBootstrapLocal(pagina, empresa) {
  await pagina.waitForFunction(
    async (empresa) =>
      new Promise((resolve) => {
        const apertura = globalThis.indexedDB.open('nu-datos');
        apertura.onerror = () => resolve(false);
        apertura.onsuccess = () => {
          const base = apertura.result;
          const transaccion = base.transaction(['meta', 'unidad_medida', 'impuesto']);
          const contexto = transaccion.objectStore('meta').get('contexto');
          const cursor = transaccion.objectStore('meta').get('sync:cursor');
          const unidades = transaccion.objectStore('unidad_medida').count();
          const impuestos = transaccion.objectStore('impuesto').count();
          transaccion.oncomplete = () => {
            base.close();
            resolve(
              contexto.result?.valor.split(':')[1] === empresa &&
                typeof cursor.result?.valor === 'string' &&
                unidades.result > 0 &&
                impuestos.result > 0,
            );
          };
          transaccion.onabort = () => {
            base.close();
            resolve(false);
          };
        };
      }),
    empresa,
  );
}

test(
  'el build registra, verifica, inicia, renueva, recupera y cierra sesión con API y PostgreSQL reales',
  { timeout: 180_000 },
  async () => {
    const servidor = await servirAppPrueba(origenApi);
    app.get(ConfigService).set('APP_ORIGIN', servidor.origen);
    const edge = path.join(
      process.env['PROGRAMFILES(X86)'] ?? '',
      'Microsoft/Edge/Application/msedge.exe',
    );
    /** @type {import('@playwright/test').Browser | undefined} */
    let navegador;
    try {
      navegador = await chromium.launch({
        headless: true,
        ...(existsSync(edge) ? { channel: 'msedge' } : {}),
      });
      for (const colorScheme of /** @type {const} */ (['light', 'dark'])) {
        const datos = entrada();
        correos.length = 0;
        const contexto = await navegador.newContext({
          colorScheme,
          reducedMotion: 'reduce',
          viewport:
            colorScheme === 'light' ? { width: 375, height: 812 } : { width: 1280, height: 800 },
        });
        const pagina = await contexto.newPage();
        /** @type {string[]} */
        const errores = [];
        pagina.on('pageerror', (error) => errores.push(error.message));
        const base = servidor.origen;
        await pagina.goto(`${base}/acceso`);
        await pagina.getByRole('link', { name: 'Crear cuenta y negocio', exact: true }).click();
        for (const [etiqueta, valor] of [
          ['Tu nombre', datos.nombre],
          ['Nombre del negocio', datos.nombre_empresa],
          ['Correo electrónico', datos.correo],
          ['Contraseña', datos.password],
        ]) {
          assert.ok(etiqueta && valor);
          await pagina.getByLabel(etiqueta, { exact: true }).filter({ visible: true }).fill(valor);
        }
        await pagina.getByRole('button', { name: 'Leer términos y encargo', exact: true }).click();
        await expect(pagina.getByRole('dialog', { name: 'Documentos del registro' })).toBeVisible();
        await expect(
          pagina
            .locator('ion-modal')
            .getByRole('heading', { name: 'Encargo de tratamiento de datos', exact: true }),
        ).toBeVisible();
        await pagina.getByRole('button', { name: 'Cerrar documento', exact: true }).click();
        await expect(pagina.getByRole('dialog')).toHaveCount(0);
        await pagina
          .getByRole('checkbox', {
            name: 'Acepto los términos y el encargo de tratamiento de datos',
            exact: true,
          })
          .click();
        await pagina
          .getByRole('checkbox', { name: 'Acepto el aviso de privacidad', exact: true })
          .click();
        const alta = pagina.waitForResponse(
          (r) => r.url().endsWith('/auth/registro') && r.request().method() === 'POST',
        );
        await pagina.getByRole('button', { name: 'Crear cuenta', exact: true }).click();
        assert.equal((await alta).status(), 202);
        await expect(pagina.getByRole('status')).toHaveText(
          'Si el correo puede registrarse, recibirás un enlace para verificarlo.',
        );
        const identidad = await empresaDelCorreo(datos.correo);
        assert.ok(identidad, 'El registro debe crear una empresa real en nucleo_test.');
        const verificacion = tokenDelCorreo();
        assert.equal(
          (await contexto.cookies()).some((cookie) => cookie.name === 'nucleo_refresh'),
          false,
        );
        await pagina.getByRole('link', { name: 'Volver al inicio de sesión', exact: true }).click();
        await pagina
          .getByLabel('Correo electrónico', { exact: true })
          .filter({ visible: true })
          .fill(datos.correo);
        await pagina
          .getByLabel('Contraseña', { exact: true })
          .filter({ visible: true })
          .fill(datos.password);
        await pagina.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
        await expect(pagina.getByRole('alert')).toHaveText(
          'Verifica tu correo antes de iniciar sesión.',
        );
        await pagina.goto(`${base}/acceso/verificar#token=${verificacion}`);
        await expect(
          pagina.getByRole('heading', { name: 'Verificar correo', exact: true }),
        ).toBeVisible();
        assert.equal(new URL(pagina.url()).hash, '');
        await pagina.getByRole('button', { name: 'Verificar correo', exact: true }).click();
        await expect(pagina.getByRole('status')).toHaveText(
          'Correo verificado. Ya puedes iniciar sesión.',
        );
        await pagina.getByRole('link', { name: 'Volver al inicio de sesión', exact: true }).click();
        await pagina
          .getByLabel('Correo electrónico', { exact: true })
          .filter({ visible: true })
          .fill(datos.correo);
        await pagina
          .getByLabel('Contraseña', { exact: true })
          .filter({ visible: true })
          .fill(datos.password);
        await pagina.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
        await pagina.getByRole('button', { name: 'Cerrar guía', exact: true }).click();
        await expect(pagina.getByRole('heading', { name: 'Inicio', exact: true })).toBeVisible();
        await esperarBootstrapLocal(pagina, identidad.id);
        const cookie = (await contexto.cookies()).find(
          (elemento) => elemento.name === 'nucleo_refresh',
        );
        assert.ok(cookie?.httpOnly && cookie.path === '/api/v1/auth' && cookie.sameSite === 'Lax');
        await pagina.reload();
        await expect(pagina.getByRole('heading', { name: 'Inicio', exact: true })).toBeVisible();
        const rotada = (await contexto.cookies()).find(
          (elemento) => elemento.name === 'nucleo_refresh',
        );
        assert.ok(rotada && rotada.value !== cookie.value, 'La recarga debe rotar la cookie real.');
        assert.equal(
          await pagina.evaluate(() =>
            Object.keys(globalThis.localStorage)
              .concat(Object.keys(globalThis.sessionStorage))
              .some((clave) => /token|refresh|sesion|password/i.test(clave)),
          ),
          false,
        );
        // Recuperar desde la sesión activa comprueba también la limpieza local tras revocación.
        correos.length = 0;
        await pagina.goto(`${base}/acceso/olvide-password`);
        await pagina
          .getByLabel('Correo electrónico', { exact: true })
          .filter({ visible: true })
          .fill(datos.correo);
        await pagina.getByRole('button', { name: 'Solicitar enlace', exact: true }).click();
        await expect(pagina.getByRole('status')).toHaveText(
          'Si la cuenta puede recibir este enlace, lo enviaremos a su correo.',
        );
        await pagina.getByRole('button', { name: 'Solicitar otro enlace', exact: true }).click();
        await expect(
          pagina.getByLabel('Correo electrónico', { exact: true }).filter({ visible: true }),
        ).toHaveValue('');
        const reset = tokenDelCorreo();
        await pagina.goto(`${base}/acceso/restablecer#token=${reset}`);
        await pagina
          .getByLabel('Contraseña nueva', { exact: true })
          .fill('Otra frase sintética segura 84');
        await pagina.getByRole('button', { name: 'Guardar contraseña', exact: true }).click();
        await expect(pagina.getByRole('status')).toHaveText(
          'Contraseña actualizada. Inicia sesión de nuevo en tus dispositivos.',
        );
        await pagina.getByRole('link', { name: 'Volver al inicio de sesión', exact: true }).click();
        await pagina
          .getByLabel('Correo electrónico', { exact: true })
          .filter({ visible: true })
          .fill(datos.correo);
        await pagina
          .getByLabel('Contraseña', { exact: true })
          .fill('Otra frase sintética segura 84');
        await pagina.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
        await expect(pagina.getByRole('heading', { name: 'Inicio', exact: true })).toBeVisible();
        await pagina.goto(`${base}/ajustes`);
        await expect(pagina.getByRole('heading', { name: 'Ajustes', exact: true })).toBeVisible();
        const [cierre] = await Promise.all([
          pagina.waitForResponse((r) => r.url().endsWith('/auth/logout')),
          pagina
            .locator('.ajustes-generales')
            .getByRole('button', { name: 'Cerrar sesión', exact: true })
            .click(),
        ]);
        assert.equal(cierre.status(), 200);
        await expect(
          pagina.getByRole('heading', { name: 'Iniciar sesión', exact: true }),
        ).toBeVisible();
        assert.equal(
          (await contexto.cookies()).some((elemento) => elemento.name === 'nucleo_refresh'),
          false,
        );
        await pagina.goto(`${base}/clientes`);
        await expect(
          pagina.getByRole('heading', { name: 'Iniciar sesión', exact: true }),
        ).toBeVisible();
        await cliente.query('BEGIN');
        try {
          await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [identidad.id]);
          const sesiones = await cliente.query(
            'SELECT count(*)::int AS cantidad FROM sesion WHERE empresa_id=$1 AND revocada_en IS NULL AND usada_en IS NULL',
            [identidad.id],
          );
          assert.equal(
            sesiones.rows[0].cantidad,
            0,
            'No deben quedar sesiones activas después del cierre.',
          );
        } finally {
          await cliente.query('ROLLBACK');
        }
        assert.deepEqual(errores, []);
        await contexto.close();
      }
    } finally {
      await navegador?.close();
      await servidor.cerrar();
    }
  },
);
