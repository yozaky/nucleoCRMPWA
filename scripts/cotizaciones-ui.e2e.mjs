import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} p */
async function sembrar(p) {
  return enEmpresa(p.cuenta.id, async () => {
    const c = await cliente.query(
      "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Papelería sintética',$2) RETURNING id",
      [p.cuenta.id, p.cuenta.membresia_id],
    );
    await cliente.query(
      "INSERT INTO producto(empresa_id,tipo,nombre,unidad_id,impuesto_id,precio_venta,precio_incluye_iva,controla_inventario,sku) SELECT $1,'producto','Cuaderno sintético',u.id,i.id,100,false,true,'SINT-01' FROM unidad_medida u CROSS JOIN impuesto i WHERE i.empresa_id IS NULL AND i.clave='iva_16' ORDER BY u.id LIMIT 1",
      [p.cuenta.id],
    );
    return /** @type {string} */ (c.rows[0].id);
  });
}
/** @param {import('@playwright/test').Page} pagina @param {string} selector @param {string|null} captura */
async function revisar(pagina, selector, captura = null) {
  const panel = pagina.locator(selector).filter({ visible: true });
  await panel.evaluate(async (el) => {
    const contenido = el.closest('ion-content') ?? el.querySelector('ion-content');
    if (contenido) {
      const scroll =
        await /** @type {HTMLElement & {getScrollElement:()=>Promise<HTMLElement>}} */ (
          contenido
        ).getScrollElement();
      const top = el.closest('ion-content')
        ? el.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop
        : 0;
      scroll.scrollTop = top;
    }
    globalThis.window.scrollTo(0, 0);
  });
  const analisis = await new AxeBuilder({ page: pagina })
    .include(selector)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  assert.deepEqual(
    analisis.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => ({ id: v.id, nodos: v.nodes.map((n) => n.failureSummary) })),
    [],
  );
  assert.equal(
    await pagina.evaluate(
      () => globalThis.document.documentElement.scrollWidth > globalThis.innerWidth,
    ),
    false,
  );
  if (captura && process.argv.includes('--capturas')) {
    const destino = path.join(RAIZ_REPOSITORIO, 'docs/capturas/T6.5m');
    await mkdir(destino, { recursive: true });
    await pagina.screenshot({ path: path.join(destino, captura + '.png'), animations: 'disabled' });
  }
}
/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} p */
async function nuevo(p) {
  await p.pagina.goto(`${p.base}/ventas/cotizaciones`);
  await expect(p.pagina.getByRole('heading', { name: 'Cotizaciones', exact: true })).toBeVisible();
  await p.pagina.getByRole('link', { name: 'Nueva cotización', exact: true }).click();
  await expect(
    p.pagina.getByRole('heading', { name: 'Nueva cotización', exact: true }),
  ).toBeVisible();
  await expect(
    p.pagina.locator('ion-select-option').filter({ hasText: 'Papelería sintética' }),
  ).toHaveCount(1);
  await p.pagina.locator('ion-select[formControlName="cliente_id"]').click();
  await p.pagina.getByRole('radio', { name: 'Papelería sintética', exact: true }).click();
  await expect(p.pagina.locator('ion-popover')).toHaveCount(0);
  await p.pagina.getByRole('button', { name: 'Buscar producto', exact: true }).click();
  await expect(
    p.pagina.locator('ion-modal').getByText('Elegir producto', { exact: true }),
  ).toBeVisible();
  await p.pagina.locator('ion-modal ion-item').filter({ hasText: 'Cuaderno sintético' }).click();
  await expect(p.pagina.locator('ion-modal')).not.toBeVisible();
  const formulario = p.pagina.locator('nu-cotizacion-formulario').filter({ visible: true });
  await formulario.getByLabel('Cantidad', { exact: true }).fill('1.500');
  await formulario.getByLabel('Descuento (%)', { exact: true }).fill('10');
  await formulario
    .getByRole('textbox', { name: 'Condiciones', exact: true })
    .fill('Entrega en tres días.');
  await expect(
    formulario.locator('nu-totales-cotizacion').getByText('$156.60', { exact: true }),
  ).toBeVisible();
  return formulario;
}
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
        const formulario = await nuevo(p);
        await revisar(p.pagina, 'nu-cotizacion-formulario');
        await revisar(p.pagina, 'nu-cotizacion-partidas', `editor-${width}-${tema}`);
        await formulario.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
        await expect(
          p.pagina.getByRole('heading', { name: 'COT-000001', exact: true }),
        ).toBeVisible({ timeout: 30000 });
        const detalle = p.pagina.locator('nu-cotizacion').filter({ visible: true });
        await expect(detalle.locator('nu-estado-etiqueta')).toHaveText('borrador');
        await detalle.getByRole('link', { name: 'Editar borrador', exact: true }).click();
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
        await expect(detalle.locator('nu-estado-etiqueta')).toHaveText('enviada');
        await detalle.getByRole('button', { name: 'Registrar aceptación', exact: true }).click();
        await p.pagina
          .getByRole('alertdialog')
          .getByRole('button', { name: 'Registrar aceptación', exact: true })
          .click();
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
        await expect(p.pagina.locator('nu-cotizaciones').getByRole('status')).toHaveText(
          '1 cotizaciones en esta página',
        );
        await revisar(p.pagina, 'nu-cotizaciones');
        await p.pagina
          .getByLabel('Buscar cotizaciones', { exact: true })
          .fill('Sin coincidencia sintética');
        await expect(p.pagina.locator('nu-cotizaciones').getByRole('status')).toHaveText(
          '0 cotizaciones en esta página',
        );
      } finally {
        await p.cerrar();
      }
    });
  }
test(
  'conflicto conserva captura y salir pide descartar explícitamente',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(1280, 800, 'light', 'dueno', 'inicio');
    try {
      await sembrar(p);
      let formulario = await nuevo(p);
      await formulario.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      const detalle = p.pagina.locator('nu-cotizacion').filter({ visible: true });
      await expect(detalle.getByRole('heading', { name: 'COT-000001' })).toBeVisible();
      await detalle.getByRole('link', { name: 'Editar borrador', exact: true }).click();
      formulario = p.pagina.locator('nu-cotizacion-formulario').filter({ visible: true });
      await formulario
        .getByRole('textbox', { name: 'Condiciones', exact: true })
        .fill('Captura que debe conservarse.');
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "UPDATE cotizacion SET condiciones='Actualización sintética del servidor.' WHERE empresa_id=$1",
          [p.cuenta.id],
        ),
      );
      await formulario.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      await expect(formulario.getByRole('alert')).toContainText('cambió');
      await expect(
        formulario.getByRole('textbox', { name: 'Condiciones', exact: true }),
      ).toHaveValue('Captura que debe conservarse.');
      await formulario
        .getByRole('button', { name: 'Recargar versión actual', exact: true })
        .click();
      await p.pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Recargar y descartar captura', exact: true })
        .click();
      await expect(
        formulario.getByRole('textbox', { name: 'Condiciones', exact: true }),
      ).toHaveValue('Actualización sintética del servidor.');
      await formulario
        .getByRole('textbox', { name: 'Condiciones', exact: true })
        .fill('Cambio sin guardar.');
      await formulario.getByRole('link', { name: 'Volver a cotizaciones', exact: true }).click();
      await p.pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Seguir editando', exact: true })
        .click();
      await expect(
        formulario.getByRole('textbox', { name: 'Condiciones', exact: true }),
      ).toHaveValue('Cambio sin guardar.');
      await formulario.getByRole('link', { name: 'Volver a cotizaciones', exact: true }).click();
      await p.pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Descartar captura y salir', exact: true })
        .click();
      await expect(
        p.pagina.getByRole('heading', { name: 'Cotizaciones', exact: true }),
      ).toBeVisible();
    } finally {
      await p.cerrar();
    }
  },
);

test(
  'la lista recorre cursores y descarta una búsqueda anterior que llega tarde',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(1280, 800, 'light', 'dueno', 'inicio');
    /** @type {()=>void} */ let liberar = () => {};
    try {
      const c = await sembrar(p);
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "INSERT INTO cotizacion(empresa_id,cliente_id,vendedor_id,folio,fecha_emision,creado_por) SELECT $1,$2,$3,'COT-'||lpad(n::text,6,'0'),'2026-10-21'::date,$3 FROM generate_series(1,51) n",
          [p.cuenta.id, c, p.cuenta.membresia_id],
        ),
      );
      await p.pagina.goto(`${p.base}/ventas/cotizaciones`);
      const lista = p.pagina.locator('nu-cotizaciones').filter({ visible: true });
      await expect(lista.getByRole('status')).toHaveText('50 cotizaciones en esta página');
      await lista.getByRole('button', { name: 'Siguiente', exact: true }).click();
      await expect(lista.getByRole('status')).toHaveText('1 cotizaciones en esta página');
      await lista.getByRole('button', { name: 'Anterior', exact: true }).click();
      await expect(lista.getByRole('status')).toHaveText('50 cotizaciones en esta página');
      /** @type {Promise<void>} */ const puerta = new Promise((resolver) => {
        liberar = resolver;
      });
      let retenida = false;
      await p.pagina.route('**/api/v1/cotizaciones?*', async (ruta) => {
        if (new URL(ruta.request().url()).searchParams.get('q') === 'Lenta') {
          const respuesta = await ruta.fetch();
          retenida = true;
          await puerta;
          await ruta.fulfill({ response: respuesta });
        } else await ruta.continue();
      });
      await lista.getByLabel('Buscar cotizaciones', { exact: true }).fill('Lenta');
      await expect.poll(() => retenida).toBe(true);
      await lista.getByLabel('Buscar cotizaciones', { exact: true }).fill('COT-000051');
      await expect(lista.getByRole('status')).toHaveText('1 cotizaciones en esta página');
      liberar();
      await p.pagina.waitForLoadState('networkidle');
      await expect(lista.getByRole('status')).toHaveText('1 cotizaciones en esta página');
      await expect(lista.getByRole('button', { name: 'COT-000051', exact: true })).toBeVisible();
    } finally {
      liberar();
      await p.cerrar();
    }
  },
);
test(
  'una respuesta perdida después de guardar bloquea repetir el alta',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
    try {
      await sembrar(p);
      const formulario = await nuevo(p);
      let guardados = 0;
      await p.pagina.route('**/api/v1/cotizaciones', async (ruta) => {
        if (ruta.request().method() === 'POST') {
          const respuesta = await ruta.fetch();
          assert.equal(respuesta.status(), 201);
          guardados++;
          await ruta.abort();
        } else await ruta.continue();
      });
      await formulario.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      await expect(formulario.getByRole('alert')).toHaveText(
        'No se pudo confirmar el guardado. Revisa la cotización en la lista antes de intentar de nuevo.',
      );
      await expect(
        formulario.getByRole('button', { name: 'Guardar borrador', exact: true }),
      ).toBeDisabled();
      assert.equal(guardados, 1);
      const filas = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT count(*) FROM cotizacion WHERE empresa_id=$1', [p.cuenta.id]),
      );
      assert.equal(filas.rows[0].count, '1');
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'Contador consulta, Caja y Gratis no entran, y no se guarda sin red',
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
            p.pagina.getByRole('link', { name: 'Nueva cotización', exact: true }),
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
      ).toBeDisabled();
      await expect(
        formulario.getByRole('textbox', { name: 'Condiciones', exact: true }),
      ).toHaveValue('Entrega en tres días.');
      const n = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT count(*) FROM cotizacion WHERE empresa_id=$1', [p.cuenta.id]),
      );
      assert.equal(n.rows[0].count, '0');
    } finally {
      await p.cerrar();
    }
  },
);
