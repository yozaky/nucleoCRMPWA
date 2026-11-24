import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { chromium, expect } from '@playwright/test';
import { revisarPago } from './ui-pagos-prueba.mjs';
import {
  authAccesoRespuestaSchema,
  clienteSchema,
  syncPushRespuestaSchema,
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
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import { servirAppPrueba } from './servidor-app-prueba.mjs';

const capturar = process.argv.includes('--capturas');
const capturas = path.join(RAIZ_REPOSITORIO, 'docs/capturas/T4.4');
const edge = path.join(
  process.env['PROGRAMFILES(X86)'] ?? '',
  'Microsoft/Edge/Application/msedge.exe',
);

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
async function cuenta() {
  const datos = await cuentaVerificada();
  const identidad = await empresaDelCorreo(datos.correo);
  assert.ok(identidad);
  return { datos, identidad };
}
/** @param {import('@playwright/test').Page} pagina @param {string} base @param {Awaited<ReturnType<typeof cuentaVerificada>>} datos */
async function entrar(pagina, base, datos) {
  await pagina.addInitScript(() => localStorage.setItem('nu_guia_completada', '1'));
  await pagina.goto(`${base}/acceso`);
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
  await pagina.goto(`${base}/clientes`);
  await expect(
    pagina
      .locator('nu-clientes')
      .filter({ visible: true })
      .getByRole('heading', { name: 'Clientes', exact: true }),
  ).toBeVisible();
  await pagina.waitForLoadState('networkidle');
}
/** @param {import('@playwright/test').Page} pagina */
async function alDia(pagina) {
  await expect
    .poll(
      () =>
        pagina.evaluate(
          () =>
            new Promise((resolve) => {
              const apertura = globalThis.indexedDB.open('nu-datos');
              apertura.onerror = () => resolve(false);
              apertura.onsuccess = () => {
                const base = apertura.result;
                const tx = base.transaction(['outbox', 'meta']);
                const cola = tx.objectStore('outbox').count();
                const cursor = tx.objectStore('meta').get('sync:cursor');
                tx.oncomplete = () => {
                  base.close();
                  resolve(cola.result === 0 && typeof cursor.result?.valor === 'string');
                };
                tx.onabort = () => {
                  base.close();
                  resolve(false);
                };
              };
            }),
        ),
      { timeout: 25_000 },
    )
    .toBe(true);
}
/** @param {import('@playwright/test').Page} pagina @param {string} selector @param {string} archivo */
async function revisar(pagina, selector, archivo) {
  const panel = pagina.locator(selector).filter({ visible: true });
  for (const aviso of await pagina
    .locator('ion-toast')
    .getByRole('button', { name: 'Cerrar', exact: true })
    .all())
    if (await aviso.isVisible()) await aviso.click();
  if (selector === 'nu-clientes')
    await panel.getByRole('heading', { name: 'Clientes', exact: true }).scrollIntoViewIfNeeded();
  else
    await panel
      .getByRole('link', { name: 'Volver a clientes', exact: true })
      .scrollIntoViewIfNeeded();
  if (capturar) {
    const destino = process.argv.includes('--capturas-estilo')
      ? path.join(RAIZ_REPOSITORIO, 'docs/capturas/T-UX.2c2/clientes')
      : selector === 'nu-clientes'
        ? path.join(RAIZ_REPOSITORIO, 'docs/capturas/T-UX.8a')
        : capturas;
    await mkdir(destino, { recursive: true });
    await pagina.screenshot({
      path: path.join(destino, `${archivo}.png`),
      animations: 'disabled',
    });
  }
  assert.equal(
    await pagina.evaluate(
      () => globalThis.document.documentElement.scrollWidth > globalThis.innerWidth,
    ),
    false,
  );
  await revisarPago(pagina, selector, 'T-UX.9d');
}
/** @param {string} empresa @param {string} nombre */
async function registro(empresa, nombre) {
  return enEmpresa(empresa, async () => {
    const r = await cliente.query(
      'SELECT id::text, nombre, telefono, correo, limite_credito::text, dias_credito, version, responsable_id::text FROM cliente WHERE empresa_id=$1 AND nombre=$2 AND eliminado_en IS NULL',
      [empresa, nombre],
    );
    return r.rows;
  });
}

for (const colorScheme of /** @type {const} */ (['light', 'dark']))
  for (const [width, height] of /** @type {const} */ ([
    [375, 812],
    [768, 1024],
    [1280, 800],
  ]))
    test(
      `clientes reales: crear, editar y buscar con y sin conexión a ${width} en ${colorScheme === 'light' ? 'claro' : 'oscuro'}`,
      { timeout: 180_000 },
      async () => {
        const servidor = await servirAppPrueba(origen);
        app.get(ConfigService).set('APP_ORIGIN', servidor.origen);
        const navegador = await chromium.launch({
          headless: true,
          ...(existsSync(edge) ? { channel: 'msedge' } : {}),
        });
        try {
          const { datos, identidad } = await cuenta();
          const contexto = await navegador.newContext({
            colorScheme,
            viewport: { width, height },
            reducedMotion: 'reduce',
            serviceWorkers: 'block',
          });
          const pagina = await contexto.newPage();
          /** @type {import('../packages/shared/dist/index.js').SyncPushRespuesta[]} */ const respuestas =
            [];
          pagina.on('response', (r) => {
            if (new URL(r.url()).pathname === '/api/v1/sync/push' && r.status() === 200)
              void r.json().then((v) => respuestas.push(syncPushRespuestaSchema.parse(v)));
          });
          /** @type {string[]} */ const errores = [];
          pagina.on('pageerror', (e) => errores.push(e.message));
          await entrar(pagina, servidor.origen, datos);
          await alDia(pagina);
          const lista = pagina.locator('nu-clientes').filter({ visible: true });
          await expect(lista.getByRole('status')).toHaveText('0 clientes encontrados');
          // La primera apertura de formulario ocurre sin red después de preparar la lista.
          await contexto.setOffline(true);
          const nuevo = lista.getByRole('link', { name: 'Nuevo cliente', exact: true });
          await nuevo.focus();
          await pagina.keyboard.press('Enter');
          const formulario = pagina.locator('nu-cliente-formulario').filter({ visible: true });
          const nombre = formulario.getByRole('textbox', { name: 'Nombre', exact: true });
          await nombre.fill('Abarrotes del Encino');
          await formulario
            .getByRole('textbox', { name: 'Teléfono', exact: true })
            .fill('55 1234 5678');
          await formulario
            .getByRole('textbox', { name: 'Correo', exact: true })
            .fill('cliente@ejemplo.invalid');
          await formulario
            .getByRole('textbox', { name: 'Límite de crédito', exact: true })
            .fill('1500.50');
          await formulario
            .getByRole('textbox', { name: 'Días de crédito', exact: true })
            .fill('30');
          await nombre.blur();
          await revisar(pagina, 'nu-cliente-formulario', `formulario-${width}-${colorScheme}`);
          await formulario.getByRole('button', { name: 'Guardar cliente', exact: true }).click();
          await expect(formulario.getByRole('status')).toHaveText(
            'Cliente guardado en este dispositivo. Se enviará automáticamente.',
          );
          await formulario.getByRole('link', { name: 'Volver a la lista', exact: true }).click();
          await expect(
            lista.getByText('Pendiente de enviar', { exact: true }).filter({ visible: true }),
          ).toBeVisible();
          await lista
            .getByText('Abarrotes del Encino', { exact: true })
            .filter({ visible: true })
            .click();
          const ficha = pagina.locator('nu-cliente-detalle').filter({ visible: true });
          await ficha.getByRole('link', { name: 'Editar cliente', exact: true }).click();
          await expect(nombre).toHaveValue('Abarrotes del Encino');
          await nombre.fill('Abarrotes del Encino Norte');
          await formulario.getByRole('button', { name: 'Guardar cliente', exact: true }).click();
          await expect(formulario.getByRole('status')).toBeVisible();
          await formulario.getByRole('link', { name: 'Volver a la lista', exact: true }).click();
          const buscar = lista.getByRole('searchbox', { name: 'Buscar clientes', exact: true });
          await buscar.fill('encino norte');
          await expect(lista.getByRole('status')).toHaveText('1 cliente encontrado');
          assert.deepEqual(await registro(identidad.id, 'Abarrotes del Encino Norte'), []);
          await contexto.setOffline(false);
          await pagina.goto(servidor.origen + '/sincronizacion');
          await pagina
            .locator('nu-sync')
            .getByRole('button', { name: 'Sincronizar ahora', exact: true })
            .click();
          await expect
            .poll(async () => (await registro(identidad.id, 'Abarrotes del Encino Norte')).length, {
              timeout: 25_000,
            })
            .toBe(1);
          await alDia(pagina);
          const persistido = (await registro(identidad.id, 'Abarrotes del Encino Norte'))[0];
          assert.ok(persistido);
          assert.equal(persistido.telefono, '+525512345678');
          assert.equal(persistido.correo, 'cliente@ejemplo.invalid');
          assert.equal(persistido.limite_credito, '1500.50');
          assert.equal(persistido.dias_credito, 30);
          assert.equal(persistido.responsable_id, identidad.membresia_id);
          assert.equal(persistido.version, 2);
          await pagina.goto(servidor.origen + '/clientes');
          await buscar.fill('encino norte');
          await expect(lista.getByRole('status')).toHaveText('1 cliente encontrado');
          await expect(
            lista.getByText('Pendiente de enviar', { exact: true }).filter({ visible: true }),
          ).toHaveCount(0);
          // La misma UI crea y edita también mientras el servidor está disponible.
          await nuevo.click();
          await nombre.fill('Papelería Robles');
          await formulario.getByRole('button', { name: 'Guardar cliente', exact: true }).click();
          await expect(formulario.getByRole('status')).toBeVisible();
          await expect
            .poll(async () => (await registro(identidad.id, 'Papelería Robles')).length, {
              timeout: 25_000,
            })
            .toBe(1);
          await alDia(pagina);
          await formulario.getByRole('link', { name: 'Volver a la lista', exact: true }).click();
          await buscar.fill('robles');
          await expect(lista.getByRole('status')).toHaveText('1 cliente encontrado');
          await lista
            .getByText('Papelería Robles', { exact: true })
            .filter({ visible: true })
            .click();
          await ficha.getByRole('link', { name: 'Editar cliente', exact: true }).click();
          await nombre.fill('Papelería Robles Centro');
          await formulario.getByRole('button', { name: 'Guardar cliente', exact: true }).click();
          await expect(formulario.getByRole('status')).toBeVisible();
          await expect
            .poll(async () => (await registro(identidad.id, 'Papelería Robles Centro')).length, {
              timeout: 25_000,
            })
            .toBe(1);
          await alDia(pagina);
          await formulario.getByRole('link', { name: 'Volver a la lista', exact: true }).click();
          await buscar.fill('robles centro');
          await expect(lista.getByRole('status')).toHaveText('1 cliente encontrado');
          await buscar.fill('');
          await expect(lista.getByRole('status')).toHaveText('2 clientes encontrados');
          await expect(lista.locator('cdk-virtual-scroll-viewport')).toHaveCount(
            width < 768 ? 1 : 0,
          );
          await expect(lista.locator('table')).toHaveCount(width < 768 ? 0 : 1);
          await revisar(pagina, 'nu-clientes', `lista-${width}-${colorScheme}`);
          await lista
            .getByText('Abarrotes del Encino Norte', { exact: true })
            .filter({ visible: true })
            .click();
          await expect(
            ficha.getByRole('heading', { name: 'Abarrotes del Encino Norte', exact: true }),
          ).toBeVisible();
          await revisar(pagina, 'nu-cliente-detalle', `ficha-${width}-${colorScheme}`);
          await contexto.setOffline(true);
          await ficha.locator('ion-segment-button[value="contactos"]').click();
          const contactos = ficha.locator('nu-contactos-cliente');
          await contactos.getByRole('button', { name: 'Nuevo contacto', exact: true }).click();
          await contactos
            .getByRole('textbox', { name: 'Nombre del contacto', exact: true })
            .fill('Persona de prueba');
          await contactos
            .getByRole('textbox', { name: 'WhatsApp del contacto (opcional)', exact: true })
            .fill('55 1234 5678');
          await contactos.getByRole('button', { name: 'Guardar contacto', exact: true }).click();
          await expect(
            contactos.getByText('Persona de prueba', { exact: true }).filter({ visible: true }),
          ).toBeVisible();
          await ficha.locator('ion-segment-button[value="resumen"]').click();
          const relaciones = ficha.locator('nu-direcciones-etiquetas');
          await relaciones.getByRole('button', { name: 'Nueva dirección', exact: true }).click();
          const direccion = relaciones.locator('nu-direccion-formulario');
          await direccion.getByRole('textbox', { name: 'Calle', exact: true }).fill('Cedro');
          await direccion
            .getByRole('textbox', { name: 'Número exterior (opcional)', exact: true })
            .fill('12B');
          await direccion
            .getByRole('textbox', { name: 'Código postal (opcional)', exact: true })
            .fill('00123');
          await direccion.getByRole('button', { name: 'Guardar dirección', exact: true }).click();
          await expect(
            relaciones.getByText('Cedro, 12B, CP 00123', { exact: true }).filter({ visible: true }),
          ).toBeVisible();
          await relaciones
            .getByRole('textbox', { name: 'Nueva etiqueta', exact: true })
            .fill('Mayoreo');
          await relaciones.getByRole('button', { name: 'Crear y asignar', exact: true }).click();
          await expect(
            relaciones.getByRole('heading', { name: 'Mayoreo', exact: true }),
          ).toBeVisible();
          const tiposPendientes = await pagina.evaluate(
            () =>
              new Promise((resolve) => {
                const apertura = globalThis.indexedDB.open('nu-datos');
                apertura.onsuccess = () => {
                  const base = apertura.result;
                  const tx = base.transaction('outbox');
                  const filas = tx.objectStore('outbox').getAll();
                  tx.oncomplete = () => {
                    base.close();
                    resolve(filas.result.map((f) => f.tipo).sort());
                  };
                };
              }),
          );
          assert.deepEqual(tiposPendientes, [
            'cliente_etiqueta.asignar',
            'contacto.crear',
            'direccion.crear',
            'etiqueta.crear',
          ]);
          await contexto.setOffline(false);
          await pagina.goto(servidor.origen + '/sincronizacion');
          await pagina
            .locator('nu-sync')
            .getByRole('button', { name: 'Sincronizar ahora', exact: true })
            .click();
          await alDia(pagina);
          const colaDespues = await pagina.evaluate(
            () =>
              new Promise((resolve) => {
                const apertura = globalThis.indexedDB.open('nu-datos');
                apertura.onsuccess = () => {
                  const base = apertura.result;
                  const tx = base.transaction('outbox');
                  const filas = tx.objectStore('outbox').getAll();
                  tx.oncomplete = () => {
                    base.close();
                    resolve(filas.result.map((f) => ({ tipo: f.tipo, estado: f.estado })));
                  };
                };
              }),
          );
          assert.deepEqual(colaDespues, []);
          await enEmpresa(identidad.id, async () => {
            const personas = await cliente.query(
              'SELECT c.nombre cliente,co.whatsapp FROM contacto co JOIN cliente c ON c.empresa_id=co.empresa_id AND c.id=co.cliente_id WHERE co.empresa_id=$1 AND co.eliminado_en IS NULL',
              [identidad.id],
            );
            assert.deepEqual(
              personas.rows,
              [{ cliente: 'Abarrotes del Encino Norte', whatsapp: '+525512345678' }],
              JSON.stringify(
                respuestas.flatMap((r) =>
                  r.resultados.map((r) => ({ entidad: r.entidad, estado: r.estado })),
                ),
              ),
            );
            const domicilios = await cliente.query(
              'SELECT cp,num_exterior FROM direccion WHERE empresa_id=$1 AND cliente_id=$2 AND eliminado_en IS NULL',
              [identidad.id, persistido.id],
            );
            assert.deepEqual(domicilios.rows, [{ cp: '00123', num_exterior: '12B' }]);
            const etiquetas = await cliente.query(
              'SELECT e.nombre FROM cliente_etiqueta ce JOIN etiqueta e ON e.empresa_id=ce.empresa_id AND e.id=ce.etiqueta_id WHERE ce.empresa_id=$1 AND ce.cliente_id=$2 AND ce.eliminado_en IS NULL',
              [identidad.id, persistido.id],
            );
            assert.deepEqual(etiquetas.rows, [{ nombre: 'Mayoreo' }]);
            assert.equal(
              (
                await cliente.query(
                  'SELECT count(*)::int cantidad FROM cliente WHERE empresa_id=$1',
                  [identidad.id],
                )
              ).rows[0].cantidad,
              2,
            );
          });
          assert.deepEqual(errores, []);
          await contexto.close();
        } finally {
          await navegador.close();
          await servidor.cerrar();
        }
      },
    );

for (const rol of /** @type {const} */ (['vendedor', 'caja_almacen', 'contador']))
  test(`la UI real respeta proyección y alcance de ${rol}`, { timeout: 90_000 }, async () => {
    const servidor = await servirAppPrueba(origen);
    app.get(ConfigService).set('APP_ORIGIN', servidor.origen);
    const navegador = await chromium.launch({
      headless: true,
      ...(existsSync(edge) ? { channel: 'msedge' } : {}),
    });
    try {
      const { datos, identidad } = await cuenta();
      const login = await post(
        'login',
        { correo: datos.correo, password: datos.password },
        { 'X-Client': 'native' },
      );
      assert.equal(login.status, 200);
      const token = authAccesoRespuestaSchema.parse(await login.json()).access_token;
      /** @param {string} nombre @param {string|null} responsable_id */
      const sembrar = async (nombre, responsable_id) => {
        const r = await fetch(`${origen.replace(/\/auth$/, '')}/clientes`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tipo: 'persona',
            nombre,
            ciclo: 'cliente',
            correo: 'privado@ejemplo.invalid',
            telefono: '55 1234 5678',
            responsable_id,
          }),
        });
        assert.equal(r.status, 201);
        return clienteSchema.parse(await r.json());
      };
      const propio = await sembrar('Cliente a cargo', identidad.membresia_id);
      const ajeno = await sembrar('Cliente sin asignar', null);
      await enEmpresa(identidad.id, async () => {
        if (rol === 'contador')
          await cliente.query(
            "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='negocio') WHERE empresa_id=$1",
            [identidad.id],
          );
        await cliente.query(
          'UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave=$2),alcance_datos=$3 WHERE id=$1',
          [identidad.membresia_id, rol, rol === 'vendedor' ? 'propios' : 'todos'],
        );
      });
      const pagina = await navegador.newPage({
        viewport: { width: 1280, height: 800 },
        reducedMotion: 'reduce',
        serviceWorkers: 'block',
      });
      await entrar(pagina, servidor.origen, datos);
      await alDia(pagina);
      const lista = pagina.locator('nu-clientes').filter({ visible: true });
      await expect(lista.getByRole('status')).toHaveText(
        rol === 'vendedor' ? '1 cliente encontrado' : '2 clientes encontrados',
      );
      await lista.getByText('Cliente a cargo', { exact: true }).filter({ visible: true }).click();
      const ficha = pagina.locator('nu-cliente-detalle').filter({ visible: true });
      await expect(ficha.getByRole('heading', { name: propio.nombre, exact: true })).toBeVisible();
      if (rol === 'vendedor') {
        await expect(
          ficha.getByRole('link', { name: 'Editar cliente', exact: true }),
        ).toBeVisible();
        await pagina.goto(`${servidor.origen}/clientes/${ajeno.id}`);
        await expect(
          pagina.getByText(
            'No se encontró el cliente en este dispositivo. Revisa la sincronización o vuelve a Clientes.',
            { exact: true },
          ),
        ).toBeVisible();
      } else {
        await expect(ficha.getByRole('link', { name: 'Editar cliente', exact: true })).toHaveCount(
          0,
        );
        await expect(ficha.getByText('privado@ejemplo.invalid', { exact: true })).toHaveCount(
          rol === 'caja_almacen' ? 0 : 1,
        );
        if (rol === 'caja_almacen') await expect(ficha.getByRole('tab')).toHaveCount(0);
        await pagina.goto(`${servidor.origen}/clientes/nuevo`);
        await expect(pagina).toHaveURL(/sin-acceso\?motivo=permiso$/u);
      }
    } finally {
      await navegador.close();
      await servidor.cerrar();
    }
  });
