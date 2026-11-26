import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  syncPushEntradaSchema,
  cotizacionDatosOperacionSchema,
} from '../packages/shared/dist/index.js';
import { sembrar, nuevo, revisar } from './ui-cotizaciones-prueba.mjs';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
for (const [width, height] of /** @type {const} */ ([
  [375, 812],
  [768, 1024],
  [1280, 800],
]))
  for (const tema of /** @type {const} */ (['light', 'dark'])) {
    test(`cotizaciones completas ${width} ${tema}`, { timeout: 120000 }, async () => {
      const p = await abrirCatalogo(width, height, tema, 'dueno', 'inicio');
      try {
        await sembrar(p);
        const lista = p.base + '/ventas/cotizaciones';
        const formulario = await nuevo(p, true);
        const modal = p.pagina.getByRole('dialog', { name: 'Crear cotización' });
        await expect(modal).toBeVisible();
        await expect(p.pagina).toHaveURL(lista);
        await revisar(p.pagina, 'nu-cotizacion-formulario');
        await revisar(p.pagina, 'nu-cotizacion-partidas', `modal-${width}-${tema}`);
        await formulario.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
        await expect(modal).toHaveCount(0);
        await expect(p.pagina).toHaveURL(lista);
        await p.pagina.getByRole('button', { name: 'COT-000001', exact: true }).click();
        await expect(
          p.pagina.getByRole('heading', { name: 'COT-000001', exact: true }),
        ).toBeVisible({ timeout: 30000 });
        const detalle = p.pagina.locator('nu-cotizacion').filter({ visible: true });
        await expect(detalle.locator('nu-estado-etiqueta')).toHaveText('borrador');
        await detalle.getByRole('button', { name: 'Editar borrador', exact: true }).click();
        await expect(
          p.pagina.getByRole('heading', { name: 'Editar cotización', exact: true }),
        ).toBeVisible();
        await formulario
          .getByRole('textbox', { name: 'Condiciones', exact: true })
          .fill('Entrega el viernes.');
        await formulario.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
        await expect(detalle.getByText('Entrega el viernes.', { exact: true })).toBeVisible();
        await detalle.getByRole('button', { name: 'Marcar enviada', exact: true }).click();
        await p.pagina
          .getByRole('alertdialog')
          .getByRole('button', { name: 'Marcar enviada', exact: true })
          .click();
        await expect(p.pagina.getByRole('alertdialog')).toHaveCount(0);
        await expect(detalle.locator('nu-estado-etiqueta')).toHaveText('enviada');
        await detalle.getByRole('button', { name: 'Registrar aceptación', exact: true }).click();
        await p.pagina
          .getByRole('alertdialog')
          .getByRole('button', { name: 'Registrar aceptación', exact: true })
          .click();
        await expect(p.pagina.getByRole('alertdialog')).toHaveCount(0);
        await expect(detalle.locator('nu-estado-etiqueta')).toHaveText('aceptada');
        await revisar(p.pagina, 'nu-cotizacion', `detalle-${width}-${tema}`);
        const filas = await enEmpresa(p.cuenta.id, () =>
          cliente.query('SELECT estado,total::text,version FROM cotizacion WHERE empresa_id=$1', [
            p.cuenta.id,
          ]),
        );
        assert.equal(filas.rowCount, 1);
        assert.equal(filas.rows[0].estado, 'aceptada');
        assert.equal(filas.rows[0].total, '156.60');
        assert.equal(filas.rows[0].version, 4);
        await detalle.getByRole('link', { name: 'Volver a cotizaciones', exact: true }).click();
        await expect(p.pagina.locator('nu-cotizaciones-lista').getByRole('status')).toHaveText(
          '1 cotizaciones en esta página',
        );
        await revisar(p.pagina, 'nu-cotizaciones');
        await p.pagina
          .getByLabel('Buscar cotizaciones', { exact: true })
          .fill('Sin coincidencia sintética');
        await expect(p.pagina.locator('nu-cotizaciones-lista').getByRole('status')).toHaveText(
          '0 cotizaciones en esta página',
        );
      } finally {
        await p.cerrar();
      }
    });
  }
test(
  'conflicto conserva la propuesta y salir pide descartar explícitamente',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(1280, 800, 'light', 'dueno', 'inicio');
    try {
      await sembrar(p);
      let formulario = await nuevo(p);
      await formulario.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      const detalle = p.pagina.locator('nu-cotizacion').filter({ visible: true });
      await expect(detalle.getByRole('heading', { name: 'COT-000001', exact: true })).toBeVisible({
        timeout: 30000,
      });
      await detalle.getByRole('button', { name: 'Editar borrador', exact: true }).click();
      formulario = p.pagina.locator('nu-cotizacion-formulario').filter({ visible: true });
      await formulario
        .getByRole('textbox', { name: 'Condiciones', exact: true })
        .fill('Cambio sin guardar.');
      await formulario.getByRole('button', { name: 'Cerrar', exact: true }).click();
      await p.pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Seguir editando', exact: true })
        .click();
      await expect(
        formulario.getByRole('textbox', { name: 'Condiciones', exact: true }),
      ).toHaveValue('Cambio sin guardar.');
      await formulario.getByRole('button', { name: 'Cerrar', exact: true }).click();
      await p.pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Descartar captura y salir', exact: true })
        .click();
      await expect(formulario).toHaveCount(0);
      await detalle.getByRole('button', { name: 'Editar borrador', exact: true }).click();
      formulario = p.pagina.locator('nu-cotizacion-formulario').filter({ visible: true });
      await expect(
        formulario.getByRole('textbox', { name: 'Condiciones', exact: true }),
      ).toHaveValue('Entrega en tres días.');
      await p.contexto.setOffline(true);
      await formulario
        .getByRole('textbox', { name: 'Condiciones', exact: true })
        .fill('Propuesta que debe conservarse.');
      await formulario.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      await expect(
        detalle.getByText('Propuesta que debe conservarse.', { exact: true }),
      ).toBeVisible();
      const id = new URL(p.pagina.url()).pathname.split('/').at(-1);
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "UPDATE cotizacion SET condiciones='Actualización sintética del servidor.' WHERE empresa_id=$1",
          [p.cuenta.id],
        ),
      );
      await p.contexto.setOffline(false);
      await detalle.getByRole('button', { name: 'Actualizar cotización', exact: true }).click();
      await expect(
        detalle.getByRole('link', { name: 'Revisar cambios pendientes', exact: true }),
      ).toBeVisible({ timeout: 30000 });
      await expect(
        detalle.getByText('Actualización sintética del servidor.', { exact: true }),
      ).toBeVisible();
      const guardada = await p.pagina.evaluate(
        (id) =>
          new Promise((resolve, reject) => {
            const apertura = globalThis.indexedDB.open('nu-datos');
            apertura.onerror = () => reject(apertura.error);
            apertura.onupgradeneeded = () => {
              apertura.transaction?.abort();
              reject(new Error('Falta la base de prueba.'));
            };
            apertura.onsuccess = () => {
              const db = apertura.result,
                q = db.transaction('outbox', 'readonly').objectStore('outbox').getAll();
              q.onerror = () => {
                db.close();
                reject(q.error);
              };
              q.onsuccess = () => {
                const filas = /** @type {unknown[]} */ (q.result);
                const op = filas.find(
                  (v) =>
                    typeof v === 'object' &&
                    v !== null &&
                    'entidad' in v &&
                    v.entidad === 'cotizacion' &&
                    'entidad_id' in v &&
                    v.entidad_id === id,
                );
                db.close();
                resolve(typeof op === 'object' && op !== null && 'datos' in op ? op.datos : null);
              };
            };
          }),
        id,
      );
      assert.equal(
        cotizacionDatosOperacionSchema.parse(guardada).captura.condiciones,
        'Propuesta que debe conservarse.',
      );
      await detalle.getByRole('link', { name: 'Revisar cambios pendientes', exact: true }).click();
      await expect(
        p.pagina.getByRole('heading', { name: 'Pendientes por revisar', exact: true }),
      ).toBeVisible();
    } finally {
      await p.cerrar();
    }
  },
);

test(
  'la lista recorre cursores y filtra localmente sin solicitudes REST de búsqueda',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(1280, 800, 'light', 'dueno', 'inicio');
    try {
      const c = await sembrar(p);
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "INSERT INTO cotizacion(empresa_id,cliente_id,vendedor_id,folio,fecha_emision,creado_por) SELECT $1,$2,$3,'COT-'||lpad(n::text,6,'0'),'2026-10-21'::date,$3 FROM generate_series(1,51) n",
          [p.cuenta.id, c, p.cuenta.membresia_id],
        ),
      );
      let solicitudes = 0;
      p.pagina.on('request', (r) => {
        if (new URL(r.url()).pathname === '/api/v1/cotizaciones') solicitudes++;
      });
      await p.pagina.goto(p.base + '/ventas/cotizaciones');
      const lista = p.pagina.locator('nu-cotizaciones').filter({ visible: true }),
        estado = lista.locator('nu-cotizaciones-lista').getByRole('status');
      await lista.getByRole('button', { name: 'Actualizar cotizaciones', exact: true }).click();
      await expect(estado).toHaveText('50 cotizaciones en esta página', { timeout: 30000 });
      await lista.getByRole('button', { name: 'Siguiente', exact: true }).click();
      await expect(estado).toHaveText('1 cotizaciones en esta página');
      await lista.getByRole('button', { name: 'Anterior', exact: true }).click();
      await expect(estado).toHaveText('50 cotizaciones en esta página');
      await lista.getByLabel('Buscar cotizaciones', { exact: true }).fill('Lenta');
      await lista.getByLabel('Buscar cotizaciones', { exact: true }).fill('COT-000051');
      await expect(estado).toHaveText('1 cotizaciones en esta página');
      await expect(lista.getByRole('button', { name: 'COT-000051', exact: true })).toBeVisible();
      assert.equal(solicitudes, 0);
    } finally {
      await p.cerrar();
    }
  },
);

test(
  'una respuesta sync perdida reenvía la misma operación sin repetir el alta',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
    try {
      await sembrar(p);
      const formulario = await nuevo(p);
      let perdida = false;
      /** @type {string[]} */ const ids = [];
      await p.pagina.route('**/api/v1/sync/push', async (ruta) => {
        const e = syncPushEntradaSchema.parse(ruta.request().postDataJSON()),
          op = e.operaciones.find((v) => v.entidad === 'cotizacion');
        if (op) ids.push(op.op_id);
        if (op && !perdida) {
          const r = await ruta.fetch();
          assert.equal(r.status(), 200);
          perdida = true;
          await ruta.abort();
        } else await ruta.continue();
      });
      await formulario.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      await expect(p.pagina.getByRole('heading', { name: 'COT-000001', exact: true })).toBeVisible({
        timeout: 30000,
      });
      assert.ok(ids.length >= 2);
      assert.equal(new Set(ids).size, 1);
      const n = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT count(*) FROM cotizacion WHERE empresa_id=$1', [p.cuenta.id]),
      );
      assert.equal(n.rows[0].count, '1');
    } finally {
      await p.cerrar();
    }
  },
);

test(
  'Contador consulta, Caja y Gratis no entran, y el dueño guarda sin red',
  { timeout: 120000 },
  async () => {
    for (const rol of /** @type {const} */ (['contador', 'caja_almacen', 'dueno'])) {
      const p = await abrirCatalogo(1280, 800, 'dark', rol, rol === 'dueno' ? 'gratis' : 'negocio');
      try {
        await p.pagina.goto(`${p.base}/ventas/cotizaciones`);
        if (rol === 'contador') {
          await expect(
            p.pagina.getByRole('heading', { name: 'Cotizaciones', exact: true }),
          ).toBeVisible();
          await expect(
            p.pagina.getByRole('button', { name: 'Nueva cotización', exact: true }),
          ).toHaveCount(0);
          await p.pagina.goto(`${p.base}/ventas/cotizaciones/nueva`);
          await expect(p.pagina).toHaveURL(/sin-acceso/);
        } else await expect(p.pagina).toHaveURL(/sin-acceso/);
      } finally {
        await p.cerrar();
      }
    }
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
    try {
      await sembrar(p);
      const formulario = await nuevo(p);
      await p.contexto.setOffline(true);
      await expect(
        formulario.getByRole('button', { name: 'Guardar borrador', exact: true }),
      ).toBeEnabled();
      await formulario.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      await expect(
        p.pagina.getByRole('heading', { name: 'Borrador local', exact: true }),
      ).toBeVisible();
      const n = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT count(*) FROM cotizacion WHERE empresa_id=$1', [p.cuenta.id]),
      );
      assert.equal(n.rows[0].count, '0');
    } finally {
      await p.cerrar();
    }
  },
);
