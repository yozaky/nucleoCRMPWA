import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import { datoLocal } from './ui-pagos-prueba.mjs';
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
    await cliente.query('UPDATE cliente SET dias_credito=15 WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      c.rows[0].id,
    ]);
    return /** @type {string} */ (c.rows[0].id);
  });
}
/** @param {unknown} selector @returns {string[]} */
function pasosSelector(selector) {
  if (typeof selector === 'string') return [selector];
  if (Array.isArray(selector)) return selector.flatMap(pasosSelector);
  throw new Error('El selector de accesibilidad no es válido.');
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
  // Un borde desplazable puede cortar un control válido; se comprueba de nuevo a la vista.
  const problemas = analisis.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  const pendientes = [];
  for (const v of problemas) {
    if (v.id !== 'target-size') {
      pendientes.push(v);
      continue;
    }
    for (const nodo of v.nodes) {
      const objetivo = pasosSelector(nodo.target).join(' ');
      await pagina.locator(objetivo).scrollIntoViewIfNeeded();
      const repetido = await new AxeBuilder({ page: pagina })
        .include(nodo.target)
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      pendientes.push(
        ...repetido.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
      );
    }
  }
  assert.deepEqual(
    pendientes.map((v) => ({
      id: v.id,
      nodos: v.nodes.map((n) => ({ problema: n.failureSummary, objetivo: n.target })),
    })),
    [],
  );
  assert.equal(
    await pagina.evaluate(
      () => globalThis.document.documentElement.scrollWidth > globalThis.innerWidth,
    ),
    false,
  );
  if (captura && process.argv.includes('--capturas')) {
    await panel.evaluate(async (el) => {
      const c = el.closest('ion-content') ?? el.querySelector('ion-content');
      if (c)
        (
          await /** @type {HTMLElement & {getScrollElement:()=>Promise<HTMLElement>}} */ (
            c
          ).getScrollElement()
        ).scrollTop = 0;
      globalThis.window.scrollTo(0, 0);
    });
    const tarea = process.argv.includes('--capturas-moneda') ? 'T-NEG.2d' : 'T-UX.9c';
    const destino = path.join(RAIZ_REPOSITORIO, 'docs/capturas', tarea);
    await mkdir(destino, { recursive: true });
    await pagina.screenshot({ path: path.join(destino, captura + '.png'), animations: 'disabled' });
  }
}
/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} p */
async function nuevo(p) {
  await p.pagina.goto(`${p.base}/ventas/notas-venta`);
  await expect(
    p.pagina.getByRole('heading', { name: 'Notas de venta', exact: true }),
  ).toBeVisible();
  await p.pagina.goto(p.base + '/ventas/notas-venta/nueva');
  await expect(
    p.pagina.getByRole('heading', { name: 'Nueva nota de venta', exact: true }),
  ).toBeVisible();
  await p.pagina
    .getByRole('searchbox', { name: 'Cliente', exact: true })
    .fill('Papelería sintética');
  const cliente = p.pagina.getByRole('option', { name: 'Papelería sintética', exact: true });
  await expect(cliente).toHaveCount(1);
  await cliente.click();
  await expect(
    p.pagina.getByRole('listbox', { name: 'Clientes encontrados', exact: true }),
  ).toHaveCount(0);
  await p.pagina.getByRole('button', { name: '+ Agregar producto', exact: true }).click();
  const productos = p.pagina.locator('ion-modal').filter({
    has: p.pagina.getByText('Elegir producto', { exact: true }),
  });
  await expect(productos).toBeVisible();
  await productos.locator('ion-item').filter({ hasText: 'Cuaderno sintético' }).click();
  await expect(productos).not.toBeVisible();
  const formulario = p.pagina.locator('nu-nota-venta-formulario').filter({ visible: true });
  await formulario.locator('ion-select[formControlName="condicion_pago"]').click();
  await p.pagina.getByRole('radio', { name: 'Crédito', exact: true }).click();
  await formulario.getByLabel('Cantidad', { exact: true }).fill('1.500');
  await formulario.getByLabel('Descuento (%)', { exact: true }).fill('10');
  await formulario
    .getByRole('textbox', { name: 'Notas', exact: true })
    .fill('Entrega en tres días.');
  await expect(
    formulario.locator('nu-totales-cotizacion').getByText('$156.60', { exact: true }),
  ).toBeVisible();
  return formulario;
}
/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} p */
async function cotizacionAceptada(p) {
  const c = await sembrar(p);
  return enEmpresa(p.cuenta.id, async () => {
    const r = await cliente.query(
      "INSERT INTO cotizacion(empresa_id,cliente_id,vendedor_id,creado_por,folio,fecha_emision,subtotal,impuestos_total,total,descuento_total,condiciones) VALUES($1,$2,$3,$3,'COT-000042','2026-10-21',135,21.60,156.60,15,'Entrega acordada') RETURNING id",
      [p.cuenta.id, c, p.cuenta.membresia_id],
    );
    const id = /** @type {string} */ (r.rows[0].id);
    await cliente.query(
      "INSERT INTO cotizacion_partida(empresa_id,cotizacion_id,orden,descripcion,unidad,cantidad,precio_unitario,precio_incluye_iva,descuento_pct,tasa_impuesto,importe,impuesto_monto,total_partida) VALUES($1,$2,0,'Cuaderno acordado','Pieza',1.500,100,false,10,0.16,135,21.60,156.60)",
      [p.cuenta.id, id],
    );
    await cliente.query(
      "UPDATE cotizacion SET estado='enviada',enviada_en=now() WHERE empresa_id=$1 AND id=$2",
      [p.cuenta.id, id],
    );
    await cliente.query(
      "UPDATE cotizacion SET estado='aceptada',aceptada_en=now() WHERE empresa_id=$1 AND id=$2",
      [p.cuenta.id, id],
    );
    return id;
  });
}

/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} p @param {string} accion */
async function confirmar(p, accion) {
  await p.pagina
    .getByRole('alertdialog')
    .getByRole('button', { name: accion, exact: true })
    .click();
}
/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} p */
async function guardar(p) {
  await p.pagina
    .locator('nu-nota-venta-formulario')
    .filter({ visible: true })
    .getByRole('button', { name: 'Guardar borrador', exact: true })
    .click();
  const d = p.pagina.locator('nu-nota-venta').filter({ visible: true });
  await expect(d.getByRole('heading', { name: /NV-\d{6}/ })).toBeVisible();
  await expect(d.locator('nu-nota-venta-detalle nu-estado-local')).toHaveCount(1);
  await expect(d.locator('nu-nota-venta-detalle nu-estado-local')).toBeHidden({
    timeout: 30000,
  });
  return d;
}
/** @param {import('@playwright/test').Locator} d */
const estado = (d) => d.locator('nu-nota-venta-detalle > header > nu-estado-etiqueta');
for (const [width, height] of /** @type {const} */ ([
  [375, 812],
  [768, 1024],
  [1280, 800],
]))
  for (const tema of /** @type {const} */ (['light', 'dark'])) {
    test(`venta completa ${width} ${tema}`, { timeout: 120000 }, async () => {
      const p = await abrirCatalogo(width, height, tema, 'dueno', 'inicio');
      try {
        await sembrar(p);
        const f = await nuevo(p);
        for (const [nombre, selector] of [
          ['Cliente', 'nu-selector-cliente input'],
          ['Condición de pago', 'ion-select[formControlName="condicion_pago"] button'],
          ['Notas', 'ion-textarea textarea'],
        ]) {
          assert.ok(nombre && selector);
          const ayuda = f.getByRole('button', { name: 'Ayuda sobre ' + nombre, exact: true });
          await ayuda.click();
          const entrada = f.locator(selector);
          await expect(entrada).toHaveAccessibleDescription(/Ejemplo:/);
          await entrada.focus();
          await p.pagina.keyboard.press('Escape');
          await expect(ayuda).toBeFocused();
          await expect(ayuda).toHaveAttribute('aria-expanded', 'false');
        }
        await expect(
          f.getByRole('searchbox', { name: 'Cliente', exact: true }),
        ).toHaveAccessibleDescription(/Obligatorio/);
        const condicion = f.getByRole('button', {
          name: 'Ayuda sobre Condición de pago',
          exact: true,
        });
        await condicion.click();
        await revisar(p.pagina, 'nu-nota-venta-cabecera', `cabecera-${width}-${tema}`);
        await condicion.press('Escape');
        await revisar(p.pagina, 'nu-nota-venta-formulario', `captura-${width}-${tema}`);
        const d = await guardar(p);
        await d.getByRole('button', { name: 'Editar borrador', exact: true }).click();
        await f.getByRole('textbox', { name: 'Notas', exact: true }).fill('Entrega el viernes.');
        await guardar(p);
        await expect(d.getByText('Entrega el viernes.', { exact: true })).toBeVisible();
        await d.getByRole('button', { name: 'Emitir nota de venta', exact: true }).click();
        await confirmar(p, 'Emitir nota de venta');
        await expect(estado(d)).toHaveText('emitida', { timeout: 30000 });
        await expect(
          d.locator('nu-nota-venta-detalle').getByText('Crédito', { exact: true }),
        ).toBeVisible();
        await revisar(p.pagina, 'nu-nota-venta', `emitida-${width}-${tema}`);
        const datos = await enEmpresa(p.cuenta.id, () =>
          cliente.query(
            'SELECT (SELECT saldo_cache::text FROM cliente WHERE empresa_id=$1) saldo,(SELECT cantidad::text FROM existencia WHERE empresa_id=$1) cantidad,(SELECT count(*) FROM movimiento_inventario WHERE empresa_id=$1) movimientos',
            [p.cuenta.id],
          ),
        );
        assert.deepEqual(datos.rows, [{ saldo: '156.60', cantidad: '-1.500', movimientos: '1' }]);
        if (width === 375 && tema === 'light') {
          const registro = await enEmpresa(p.cuenta.id, () =>
            cliente.query('SELECT id,cliente_id FROM nota_venta WHERE empresa_id=$1', [
              p.cuenta.id,
            ]),
          );
          const id = String(registro.rows[0].id),
            c = String(registro.rows[0].cliente_id);
          await p.pagina.goto(p.base + '/cobranza/pagos/nuevo?cliente_id=' + c);
          const pago = p.pagina.locator('nu-pago-formulario').filter({ visible: true });
          await expect(
            pago.getByRole('textbox', { name: 'Monto del cobro', exact: true }),
          ).toBeEnabled();
          await expect(
            pago.getByRole('textbox', { name: 'Abono a NV-000001', exact: true }),
          ).toBeVisible();
          await pago.getByRole('textbox', { name: 'Monto del cobro', exact: true }).fill('156.60');
          await pago.getByRole('button', { name: 'Sugerir abonos', exact: true }).click();
          await pago.getByRole('button', { name: 'Registrar cobro', exact: true }).click();
          const recibo = p.pagina.locator('nu-pago').filter({ visible: true });
          await expect(
            recibo.getByRole('heading', { name: 'REC-000001', exact: true }),
          ).toBeVisible();
          await expect
            .poll(() => datoLocal(p.pagina, 'nota_venta', p.cuenta.id, id, 'saldo'), {
              timeout: 30000,
            })
            .toBe('0.00');
          await recibo
            .getByRole('textbox', { name: 'Motivo de cancelación', exact: true })
            .fill('Reversión del cobro de prueba');
          await recibo.getByRole('button', { name: 'Cancelar cobro', exact: true }).click();
          await confirmar(p, 'Cancelar cobro');
          await expect(recibo.getByText('Cancelado', { exact: true })).toBeVisible();
          const actual = await enEmpresa(p.cuenta.id, () =>
            cliente.query('SELECT version FROM nota_venta WHERE empresa_id=$1 AND id=$2', [
              p.cuenta.id,
              id,
            ]),
          );
          await expect
            .poll(() => datoLocal(p.pagina, 'nota_venta', p.cuenta.id, id, 'version'), {
              timeout: 30000,
            })
            .toBe(actual.rows[0].version);
          await p.pagina.goto(p.base + '/ventas/notas-venta/' + id);
          await expect(estado(d)).toHaveText('emitida');
        }
        await d.getByRole('link', { name: 'Volver a notas de venta', exact: true }).click();
        await expect(p.pagina.locator('nu-notas-venta-lista').getByRole('status')).toHaveText(
          '1 nota de venta en esta página',
        );
        await revisar(p.pagina, 'nu-notas-venta', `lista-${width}-${tema}`);
        await p.pagina
          .locator('nu-notas-venta-lista')
          .getByRole('button', { name: /NV-000001/ })
          .click();
        await d
          .getByRole('textbox', { name: 'Motivo de cancelación', exact: true })
          .fill('Cliente cambió la entrega.');
        await d.getByRole('button', { name: 'Cancelar nota de venta', exact: true }).click();
        await confirmar(p, 'Cancelar nota de venta');
        await expect(estado(d)).toHaveText('cancelada');
        await revisar(p.pagina, 'nu-nota-venta');
        const final = await enEmpresa(p.cuenta.id, () =>
          cliente.query(
            'SELECT (SELECT saldo_cache::text FROM cliente WHERE empresa_id=$1) saldo,(SELECT cantidad::text FROM existencia WHERE empresa_id=$1) cantidad,(SELECT count(*) FROM movimiento_inventario WHERE empresa_id=$1 AND revierte_a IS NOT NULL) reversos',
            [p.cuenta.id],
          ),
        );
        assert.deepEqual(final.rows, [{ saldo: '0.00', cantidad: '0.000', reversos: '1' }]);
      } finally {
        await p.cerrar();
      }
    });
  }
for (const rol of /** @type {const} */ (['caja_almacen', 'vendedor']))
  test(`${rol} prepara y emite sin cancelar`, { timeout: 120000 }, async () => {
    const p = await abrirCatalogo(375, 812, 'light', rol, 'inicio');
    try {
      await sembrar(p);
      await nuevo(p);
      const d = await guardar(p);
      await d.getByRole('button', { name: 'Emitir nota de venta', exact: true }).click();
      await confirmar(p, 'Emitir nota de venta');
      await expect(estado(d)).toHaveText('emitida');
      await expect(
        d.getByRole('button', { name: 'Cancelar nota de venta', exact: true }),
      ).toHaveCount(0);
    } finally {
      await p.cerrar();
    }
  });
test('Contador solo consulta y Gratis no descarga las notas', { timeout: 120000 }, async () => {
  for (const rol of /** @type {const} */ (['contador', 'dueno'])) {
    const p = await abrirCatalogo(
      1280,
      800,
      'dark',
      rol,
      rol === 'contador' ? 'negocio' : 'gratis',
    );
    try {
      await p.pagina.goto(`${p.base}/ventas/notas-venta`);
      if (rol === 'contador') {
        await expect(
          p.pagina.getByRole('heading', { name: 'Notas de venta', exact: true }),
        ).toBeVisible();
        await expect(
          p.pagina.getByRole('button', { name: 'Nueva nota de venta', exact: true }),
        ).toHaveCount(0);
      } else
        await expect(
          p.pagina.getByRole('heading', { name: 'Acceso no disponible', exact: true }),
        ).toBeVisible();
    } finally {
      await p.cerrar();
    }
  }
});
test(
  'respuesta de emisión perdida: reintenta la misma clave, sin repetir saldo o inventario',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'dark', 'dueno', 'inicio');
    try {
      await sembrar(p);
      await nuevo(p);
      const d = await guardar(p);
      await p.pagina.waitForLoadState('networkidle');
      // Aísla el reintento explícito de una confirmación válida por pull en segundo plano.
      await p.pagina.route(/\/api\/v1\/sync\/(?:bootstrap|pull)\?/, (ruta) => ruta.abort());
      /** @type {(string|undefined)[]} */ const claves = [];
      await p.pagina.route('**/api/v1/notas-venta/*/emitir', async (ruta) => {
        claves.push(ruta.request().headers()['idempotency-key']);
        const r = await ruta.fetch();
        assert.equal(r.status(), 200);
        if (claves.length === 1) await ruta.abort();
        else await ruta.fulfill({ response: r });
      });
      await d.getByRole('button', { name: 'Emitir nota de venta', exact: true }).click();
      await confirmar(p, 'Emitir nota de venta');
      await expect(
        d.getByRole('button', { name: 'Reintentar emisión', exact: true }),
      ).toBeVisible();
      await expect(d.getByRole('button', { name: 'Editar borrador', exact: true })).toHaveCount(0);
      await d.getByRole('button', { name: 'Reintentar emisión', exact: true }).click();
      await confirmar(p, 'Emitir nota de venta');
      await expect(estado(d)).toHaveText('emitida');
      assert.equal(claves.length, 2);
      assert.ok(claves[0]);
      assert.equal(claves[0], claves[1]);
      const m = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT count(*) FROM movimiento_inventario WHERE empresa_id=$1', [
          p.cuenta.id,
        ]),
      );
      assert.equal(m.rows[0].count, '1');
    } finally {
      await p.cerrar();
    }
  },
);
for (const viaPedido of [false, true])
  test(
    `conversión ${viaPedido ? 'pedido' : 'cotización'} conserva partidas y permite ajustar cabecera`,
    { timeout: 120000 },
    async () => {
      const p = await abrirCatalogo(1280, 800, 'dark', 'dueno', 'inicio');
      try {
        const id = await cotizacionAceptada(p);
        await p.pagina.goto(`${p.base}/ventas/cotizaciones/${id}`);
        if (viaPedido) {
          await p.pagina
            .locator('nu-cotizacion')
            .filter({ visible: true })
            .getByRole('button', { name: 'Crear pedido', exact: true })
            .click();
          await confirmar(p, 'Crear pedido');
          await expect(
            p.pagina
              .locator('nu-pedido')
              .filter({ visible: true })
              .getByRole('heading', { name: 'PED-000001', exact: true }),
          ).toBeVisible();
        }
        const origen = p.pagina
          .locator(viaPedido ? 'nu-pedido' : 'nu-cotizacion')
          .filter({ visible: true });
        await origen.getByRole('button', { name: 'Crear nota de venta', exact: true }).click();
        await confirmar(p, 'Crear nota de venta');
        const d = p.pagina.locator('nu-nota-venta').filter({ visible: true });
        await expect(d.getByRole('heading', { name: 'NV-000001', exact: true })).toBeVisible();
        await expect(d.locator('tbody th').filter({ hasText: 'Cuaderno acordado' })).toBeVisible();
        await d.getByRole('button', { name: 'Editar borrador', exact: true }).click();
        const f = p.pagina.locator('nu-nota-venta-formulario').filter({ visible: true });
        await expect(f.getByRole('textbox', { name: 'Cantidad', exact: true })).toBeDisabled();
        await f
          .getByRole('textbox', { name: 'Notas', exact: true })
          .fill('Entrega acordada sin recaptura.');
        await guardar(p);
        await expect(d.locator('tbody th').filter({ hasText: 'Cuaderno acordado' })).toBeVisible();
        await expect(d.getByText('Entrega acordada sin recaptura.', { exact: true })).toBeVisible();
        await revisar(p.pagina, 'nu-nota-venta');
        await d
          .getByRole('link', {
            name: viaPedido ? 'Consultar pedido de origen' : 'Consultar cotización de origen',
            exact: true,
          })
          .click();
        await expect(
          origen.getByRole('link', { name: 'Consultar nota de venta', exact: true }),
        ).toBeVisible();
        await expect(
          origen.getByRole('button', { name: 'Crear nota de venta', exact: true }),
        ).toHaveCount(0);
        if (viaPedido) {
          await origen.getByRole('link', { name: 'Consultar nota de venta', exact: true }).click();
          await d.getByRole('button', { name: 'Emitir nota de venta', exact: true }).click();
          await confirmar(p, 'Emitir nota de venta');
          await expect(estado(d)).toHaveText('emitida');
          await d
            .getByRole('textbox', { name: 'Motivo de cancelación', exact: true })
            .fill('Cliente canceló el acuerdo.');
          await d.getByRole('button', { name: 'Cancelar nota de venta', exact: true }).click();
          await confirmar(p, 'Cancelar nota de venta');
          await expect(estado(d)).toHaveText('cancelada');
          await d.getByRole('link', { name: 'Consultar pedido de origen', exact: true }).click();
          await origen
            .getByRole('textbox', { name: 'Motivo de cancelación', exact: true })
            .fill('Nota cancelada y sin surtidos.');
          await origen.getByRole('button', { name: 'Cancelar pedido', exact: true }).click();
          await confirmar(p, 'Cancelar pedido');
          await expect(origen.locator('nu-estado-etiqueta')).toHaveText('cancelado');
        }
      } finally {
        await p.cerrar();
      }
    },
  );
test(
  'captura conserva conflicto local, protege salida y permite guardar sin conexión',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(768, 1024, 'light', 'dueno', 'inicio');
    try {
      await sembrar(p);
      const f = await nuevo(p);
      await p.contexto.setOffline(true);
      await expect(f.getByRole('button', { name: 'Guardar borrador', exact: true })).toBeEnabled();
      await p.contexto.setOffline(false);
      await f.getByRole('link', { name: 'Volver a notas de venta', exact: true }).click();
      await confirmar(p, 'Seguir editando');
      await expect(
        f.getByRole('heading', { name: 'Nueva nota de venta', exact: true }),
      ).toBeVisible();
      const d = await guardar(p);
      await d.getByRole('button', { name: 'Editar borrador', exact: true }).click();
      await f.getByRole('textbox', { name: 'Notas', exact: true }).fill('Captura que se conserva.');
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "UPDATE nota_venta SET notas='Cambio en otro dispositivo' WHERE empresa_id=$1",
          [p.cuenta.id],
        ),
      );
      await p.pagina.evaluate(() =>
        globalThis.window.dispatchEvent(new globalThis.Event('online')),
      );
      await expect
        .poll(
          () =>
            p.pagina.evaluate(
              () =>
                new Promise((resolve, reject) => {
                  const abrir = globalThis.indexedDB.open('nu-datos');
                  abrir.onerror = () => reject(abrir.error);
                  abrir.onsuccess = () => {
                    const db = abrir.result,
                      t = db.transaction('nota_venta', 'readonly'),
                      r = t.objectStore('nota_venta').getAll();
                    t.oncomplete = () => {
                      db.close();
                      resolve(r.result.some((f) => f.datos.notas === 'Cambio en otro dispositivo'));
                    };
                    t.onerror = () => {
                      db.close();
                      reject(t.error);
                    };
                  };
                }),
            ),
          { timeout: 30000 },
        )
        .toBe(true);
      await f.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      await expect(f.getByRole('textbox', { name: 'Notas', exact: true })).toHaveValue(
        'Captura que se conserva.',
      );
      await expect(f.getByRole('button', { name: 'Guardar borrador', exact: true })).toBeDisabled();
      await f.getByRole('button', { name: 'Recargar versión actual', exact: true }).click();
      await confirmar(p, 'Recargar y descartar captura');
      await expect(f.getByRole('textbox', { name: 'Notas', exact: true })).toHaveValue(
        'Cambio en otro dispositivo',
      );
    } finally {
      await p.cerrar();
    }
  },
);

test(
  'cancelación con respuesta perdida exige actualizar y no repite reversos',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'dark', 'dueno', 'inicio');
    try {
      await sembrar(p);
      await nuevo(p);
      const d = await guardar(p);
      await d.getByRole('button', { name: 'Emitir nota de venta', exact: true }).click();
      await confirmar(p, 'Emitir nota de venta');
      await expect(estado(d)).toHaveText('emitida');
      let enviados = 0;
      await p.pagina.route('**/api/v1/notas-venta/*/cancelar', async (ruta) => {
        const r = await ruta.fetch();
        assert.equal(r.status(), 200);
        enviados++;
        await ruta.abort();
      });
      await d
        .getByRole('textbox', { name: 'Motivo de cancelación', exact: true })
        .fill('Se canceló la entrega.');
      await d.getByRole('button', { name: 'Cancelar nota de venta', exact: true }).click();
      await confirmar(p, 'Cancelar nota de venta');
      await expect(
        d.getByRole('button', { name: 'Cancelar nota de venta', exact: true }),
      ).toBeDisabled();
      await d.getByRole('button', { name: 'Actualizar nota', exact: true }).click();
      await expect(estado(d)).toHaveText('cancelada');
      assert.equal(enviados, 1);
      const m = await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          'SELECT count(*) FROM movimiento_inventario WHERE empresa_id=$1 AND revierte_a IS NOT NULL',
          [p.cuenta.id],
        ),
      );
      assert.equal(m.rows[0].count, '1');
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'conversión con respuesta perdida se recupera desde el enlace oficial, sin duplicados',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(768, 1024, 'light', 'dueno', 'inicio');
    try {
      const id = await cotizacionAceptada(p);
      await p.pagina.goto(`${p.base}/ventas/cotizaciones/${id}`);
      const q = p.pagina.locator('nu-cotizacion').filter({ visible: true });
      let enviados = 0;
      await p.pagina.route('**/api/v1/cotizaciones/*/convertir', async (ruta) => {
        const r = await ruta.fetch();
        assert.equal(r.status(), 201);
        enviados++;
        await ruta.abort();
      });
      await q.getByRole('button', { name: 'Crear nota de venta', exact: true }).click();
      await confirmar(p, 'Crear nota de venta');
      await expect(
        q.getByRole('button', { name: 'Crear nota de venta', exact: true }),
      ).toBeDisabled();
      await q.getByRole('button', { name: 'Actualizar cotización', exact: true }).click();
      await q.getByRole('link', { name: 'Consultar nota de venta', exact: true }).click();
      await expect(
        p.pagina
          .locator('nu-nota-venta')
          .filter({ visible: true })
          .getByRole('heading', { name: 'NV-000001', exact: true }),
      ).toBeVisible();
      assert.equal(enviados, 1);
      const m = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT count(*) FROM nota_venta WHERE empresa_id=$1', [p.cuenta.id]),
      );
      assert.equal(m.rows[0].count, '1');
    } finally {
      await p.cerrar();
    }
  },
);
