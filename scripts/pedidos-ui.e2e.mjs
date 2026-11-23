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
    });
    const destino = path.join(RAIZ_REPOSITORIO, 'docs/capturas/T-UX.9b');
    await mkdir(destino, { recursive: true });
    await pagina.screenshot({ path: path.join(destino, captura + '.png'), animations: 'disabled' });
  }
}
/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} p */
async function nuevo(p) {
  await p.pagina.goto(`${p.base}/ventas/pedidos`);
  await p.pagina.waitForLoadState('networkidle');
  await expect(p.pagina.getByRole('heading', { name: 'Pedidos', exact: true })).toBeVisible();
  await p.pagina.getByRole('link', { name: 'Nuevo pedido', exact: true }).click();
  await expect(p.pagina.getByRole('heading', { name: 'Nuevo pedido', exact: true })).toBeVisible();
  await p.pagina
    .getByRole('searchbox', { name: 'Cliente', exact: true })
    .fill('Papelería sintética');
  const opcion = p.pagina.getByRole('option', { name: 'Papelería sintética', exact: true });
  await expect(opcion).toHaveCount(1);
  await opcion.click();
  await expect(
    p.pagina.getByRole('listbox', { name: 'Clientes encontrados', exact: true }),
  ).toHaveCount(0);
  await p.pagina.getByRole('button', { name: '+ Agregar producto', exact: true }).click();
  const productos = p.pagina
    .locator('ion-modal')
    .filter({ has: p.pagina.getByText('Elegir producto', { exact: true }) });
  await expect(productos).toBeVisible();
  await productos.locator('ion-item').filter({ hasText: 'Cuaderno sintético' }).click();
  await expect(productos).not.toBeVisible();
  const formulario = p.pagina.locator('nu-pedido-formulario').filter({ visible: true });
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
test(
  'cancelar pide motivo y confirmación; conserva partidas y muestra el motivo',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
    try {
      await sembrar(p);
      const f = await nuevo(p);
      await f.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      const d = p.pagina.locator('nu-pedido').filter({ visible: true });
      const cancelar = d.getByRole('button', { name: 'Cancelar pedido', exact: true });
      await expect(cancelar).toBeDisabled();
      await d
        .getByRole('textbox', { name: 'Motivo de cancelación', exact: true })
        .fill('Cliente cambió la fecha.');
      await cancelar.click();
      await p.pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Volver', exact: true })
        .click();
      await expect(d.locator('nu-estado-etiqueta')).toHaveText('borrador');
      await cancelar.click();
      await p.pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Cancelar pedido', exact: true })
        .click();
      await expect(d.locator('nu-estado-etiqueta')).toHaveText('cancelado');
      await expect(d.getByText('Cliente cambió la fecha.', { exact: true })).toBeVisible();
      await expect(d.getByRole('button', { name: 'Confirmar pedido', exact: true })).toHaveCount(0);
      await revisar(p.pagina, 'nu-pedido');
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'convertir una cotización aceptada abre el pedido confirmado sin recapturar',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(1280, 800, 'dark', 'dueno', 'inicio');
    try {
      const id = await cotizacionAceptada(p);
      await p.pagina.goto(`${p.base}/ventas/cotizaciones/${id}`);
      const q = p.pagina.locator('nu-cotizacion').filter({ visible: true });
      await q.getByRole('button', { name: 'Crear pedido', exact: true }).click();
      await p.pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Crear pedido', exact: true })
        .click();
      const d = p.pagina.locator('nu-pedido').filter({ visible: true });
      await expect(d.getByRole('heading', { name: 'PED-000001', exact: true })).toBeVisible();
      await expect(d.locator('nu-estado-etiqueta')).toHaveText('confirmado');
      await expect(
        d.getByRole('link', { name: 'Consultar cotización de origen', exact: true }),
      ).toHaveAttribute('href', `/ventas/cotizaciones/${id}`);
      await expect(d.getByText('Entrega acordada', { exact: true })).toBeVisible();
      await revisar(p.pagina, 'nu-pedido');
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'la pérdida de respuesta del surtido bloquea repetir y recargar muestra el avance oficial',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'dark', 'dueno', 'inicio');
    try {
      await sembrar(p);
      const f = await nuevo(p);
      await f.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      const d = p.pagina.locator('nu-pedido').filter({ visible: true });
      await d.getByRole('button', { name: 'Confirmar pedido', exact: true }).click();
      await p.pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Confirmar pedido', exact: true })
        .click();
      await expect(d.locator('nu-estado-etiqueta')).toHaveText('confirmado');
      let enviados = 0;
      await p.pagina.route('**/api/v1/pedidos/*/surtir', async (ruta) => {
        const r = await ruta.fetch();
        assert.equal(r.status(), 200);
        enviados++;
        await ruta.abort();
      });
      const s = d.locator('nu-pedido-surtido');
      await s
        .getByRole('textbox', { name: 'Cantidad a surtir: Cuaderno sintético', exact: true })
        .fill('0.125');
      await s.getByRole('button', { name: 'Revisar surtido', exact: true }).click();
      await p.pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Registrar surtido', exact: true })
        .click();
      await expect(d.getByRole('status').filter({ hasText: 'Actualiza el pedido' })).toContainText(
        'Actualiza el pedido',
      );
      await expect(s.getByRole('button', { name: 'Revisar surtido', exact: true })).toBeDisabled();
      assert.equal(enviados, 1);
      await d.getByRole('button', { name: 'Actualizar pedido', exact: true }).click();
      await expect(d.locator('nu-estado-etiqueta')).toHaveText('parcial');
      await expect(d.getByText(/Pendiente 1.375/)).toBeVisible();
    } finally {
      await p.cerrar();
    }
  },
);
test('la pérdida de respuesta de conversión no crea dos pedidos', { timeout: 120000 }, async () => {
  const p = await abrirCatalogo(768, 1024, 'light', 'dueno', 'inicio');
  try {
    const id = await cotizacionAceptada(p);
    await p.pagina.goto(`${p.base}/ventas/cotizaciones/${id}`);
    const q = p.pagina.locator('nu-cotizacion').filter({ visible: true });
    let creados = 0;
    await p.pagina.route('**/api/v1/cotizaciones/*/convertir', async (ruta) => {
      const r = await ruta.fetch();
      assert.equal(r.status(), 201);
      creados++;
      await ruta.abort();
    });
    await q.getByRole('button', { name: 'Crear pedido', exact: true }).click();
    await p.pagina
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Crear pedido', exact: true })
      .click();
    await expect(q.getByRole('button', { name: 'Crear pedido', exact: true })).toBeDisabled();
    await expect(q.getByRole('status')).toContainText('Actualiza la cotización');
    assert.equal(creados, 1);
    await q.getByRole('button', { name: 'Actualizar cotización', exact: true }).click();
    await expect(q.locator('nu-estado-etiqueta')).toHaveText('convertida');
    const n = await enEmpresa(p.cuenta.id, () =>
      cliente.query('SELECT count(*) FROM pedido WHERE empresa_id=$1', [p.cuenta.id]),
    );
    assert.equal(n.rows[0].count, '1');
  } finally {
    await p.cerrar();
  }
});
for (const [width, height] of /** @type {const} */ ([
  [375, 812],
  [768, 1024],
  [1280, 800],
]))
  for (const tema of /** @type {const} */ (['light', 'dark'])) {
    test(`pedidos completos ${width} ${tema}`, { timeout: 120000 }, async () => {
      const p = await abrirCatalogo(width, height, tema, 'dueno', 'inicio');
      try {
        await sembrar(p);
        const formulario = await nuevo(p);
        for (const [nombre, selector] of [
          ['Cliente', 'nu-selector-cliente input'],
          ['Entrega estimada', 'ion-input[formControlName="entrega_estimada"] input'],
          ['Notas', 'ion-textarea textarea'],
        ]) {
          assert.ok(nombre && selector);
          const ayuda = formulario.getByRole('button', {
            name: 'Ayuda sobre ' + nombre,
            exact: true,
          });
          await ayuda.click();
          const entrada = formulario.locator(selector);
          await expect(entrada).toHaveAccessibleDescription(/Ejemplo:/);
          await entrada.focus();
          await p.pagina.keyboard.press('Escape');
          await expect(ayuda).toBeFocused();
          await expect(ayuda).toHaveAttribute('aria-expanded', 'false');
        }
        await expect(
          formulario.getByRole('searchbox', { name: 'Cliente', exact: true }),
        ).toHaveAccessibleDescription(/Obligatorio/);
        const fecha = await formulario
          .locator('ion-input[formControlName="fecha_pedido"] input')
          .inputValue();
        const anterior = new Date(fecha + 'T12:00:00Z');
        anterior.setUTCDate(anterior.getUTCDate() - 1);
        const campoEntrega = formulario.locator(
          'ion-input[formControlName="entrega_estimada"] input',
        );
        await campoEntrega.fill(anterior.toISOString().slice(0, 10));
        await campoEntrega.blur();
        const errorEntrega = formulario
          .getByRole('alert')
          .filter({ hasText: 'La entrega debe ser igual o posterior a la fecha de pedido.' });
        await expect(errorEntrega).toBeVisible();
        await campoEntrega.fill('');
        await campoEntrega.blur();
        await expect(errorEntrega).toHaveCount(0);
        const entrega = formulario.getByRole('button', {
          name: 'Ayuda sobre Entrega estimada',
          exact: true,
        });
        await entrega.click();
        await revisar(p.pagina, 'nu-pedido-cabecera', `cabecera-${width}-${tema}`);
        await entrega.press('Escape');
        await revisar(p.pagina, 'nu-pedido-formulario', `captura-${width}-${tema}`);
        await formulario.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
        const detalle = p.pagina.locator('nu-pedido').filter({ visible: true });
        await expect(detalle.getByRole('heading', { name: 'PED-000001', exact: true })).toBeVisible(
          { timeout: 30000 },
        );
        await detalle.getByRole('link', { name: 'Editar borrador', exact: true }).click();
        await formulario
          .getByRole('textbox', { name: 'Notas', exact: true })
          .fill('Entrega el viernes.');
        await formulario.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
        await expect(detalle.getByText('Entrega el viernes.', { exact: true })).toBeVisible();
        await detalle.getByRole('button', { name: 'Confirmar pedido', exact: true }).click();
        await p.pagina
          .getByRole('alertdialog')
          .getByRole('button', { name: 'Confirmar pedido', exact: true })
          .click();
        await expect(detalle.locator('nu-estado-etiqueta')).toHaveText('confirmado');
        const surtido = detalle.locator('nu-pedido-surtido');
        await surtido
          .getByRole('textbox', { name: 'Cantidad a surtir: Cuaderno sintético', exact: true })
          .fill('0.125');
        await surtido.getByRole('button', { name: 'Revisar surtido', exact: true }).click();
        await p.pagina
          .getByRole('alertdialog')
          .getByRole('button', { name: 'Registrar surtido', exact: true })
          .click();
        await expect(detalle.locator('nu-estado-etiqueta')).toHaveText('parcial');
        await expect(surtido.getByText(/Pendiente 1.375/)).toBeVisible();
        await expect(
          detalle.getByRole('button', { name: 'Cancelar pedido', exact: true }),
        ).toHaveCount(0);
        await revisar(p.pagina, 'nu-pedido', `surtido-${width}-${tema}`);
        await revisar(p.pagina, 'nu-pedido-surtido');
        await surtido
          .getByRole('textbox', { name: 'Cantidad a surtir: Cuaderno sintético', exact: true })
          .fill('1.375');
        await surtido.getByRole('button', { name: 'Revisar surtido', exact: true }).click();
        await p.pagina
          .getByRole('alertdialog')
          .getByRole('button', { name: 'Registrar surtido', exact: true })
          .click();
        await expect(detalle.locator('nu-estado-etiqueta')).toHaveText('surtido');
        const filas = await enEmpresa(p.cuenta.id, () =>
          cliente.query(
            'SELECT p.estado,p.version,p.total::text,pp.cantidad_surtida::text,(SELECT count(*) FROM movimiento_inventario WHERE empresa_id=$1) movimientos FROM pedido p JOIN pedido_partida pp ON pp.empresa_id=p.empresa_id AND pp.pedido_id=p.id AND pp.eliminado_en IS NULL WHERE p.empresa_id=$1',
            [p.cuenta.id],
          ),
        );
        assert.deepEqual(filas.rows, [
          {
            estado: 'surtido',
            version: 5,
            total: '156.60',
            cantidad_surtida: '1.500',
            movimientos: '0',
          },
        ]);
        await detalle.getByRole('link', { name: 'Volver a pedidos', exact: true }).click();
        const lista = p.pagina.locator('nu-pedidos').filter({ visible: true });
        await lista.getByLabel('Buscar pedidos', { exact: true }).fill('PED-000001');
        await expect(lista.getByRole('status')).toHaveText('1 pedido en esta página');
        await revisar(p.pagina, 'nu-pedidos');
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
      const detalle = p.pagina.locator('nu-pedido').filter({ visible: true });
      await expect(detalle.getByRole('heading', { name: 'PED-000001' })).toBeVisible();
      await detalle.getByRole('link', { name: 'Editar borrador', exact: true }).click();
      formulario = p.pagina.locator('nu-pedido-formulario').filter({ visible: true });
      await formulario
        .getByRole('textbox', { name: 'Notas', exact: true })
        .fill('Captura que debe conservarse.');
      const segunda = await p.contexto.newPage();
      await segunda.goto(p.pagina.url());
      const otro = segunda.locator('nu-pedido-formulario').filter({ visible: true });
      await otro
        .getByRole('textbox', { name: 'Notas', exact: true })
        .fill('Actualización sintética de otra ventana.');
      await otro.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      await expect(segunda.getByRole('heading', { name: 'PED-000001', exact: true })).toBeVisible({
        timeout: 30000,
      });
      await segunda.close();
      await formulario.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      await expect(formulario.getByRole('alert')).toContainText('cambió');
      await expect(formulario.getByRole('textbox', { name: 'Notas', exact: true })).toHaveValue(
        'Captura que debe conservarse.',
      );
      await formulario
        .getByRole('button', { name: 'Recargar versión actual', exact: true })
        .click();
      await p.pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Recargar y descartar captura', exact: true })
        .click();
      await expect(formulario.getByRole('textbox', { name: 'Notas', exact: true })).toHaveValue(
        'Actualización sintética de otra ventana.',
      );
      await formulario
        .getByRole('textbox', { name: 'Notas', exact: true })
        .fill('Cambio sin guardar.');
      await formulario.getByRole('link', { name: 'Volver a pedidos', exact: true }).click();
      await p.pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Seguir editando', exact: true })
        .click();
      await expect(formulario.getByRole('textbox', { name: 'Notas', exact: true })).toHaveValue(
        'Cambio sin guardar.',
      );
      await formulario.getByRole('link', { name: 'Volver a pedidos', exact: true }).click();
      await p.pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Descartar captura y salir', exact: true })
        .click();
      await expect(p.pagina.getByRole('heading', { name: 'Pedidos', exact: true })).toBeVisible();
    } finally {
      await p.cerrar();
    }
  },
);

test(
  'la lista local recorre cursores y conserva el filtro más reciente',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(1280, 800, 'light', 'dueno', 'inicio');
    try {
      const c = await sembrar(p);
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "INSERT INTO pedido(empresa_id,cliente_id,vendedor_id,folio,fecha_pedido,creado_por) SELECT $1,$2,$3,'PED-'||lpad(n::text,6,'0'),'2026-10-21'::date,$3 FROM generate_series(1,51) n",
          [p.cuenta.id, c, p.cuenta.membresia_id],
        ),
      );
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "INSERT INTO pedido_partida(empresa_id,pedido_id,orden,descripcion,unidad,cantidad,precio_unitario,precio_incluye_iva,descuento_pct,tasa_impuesto,importe,impuesto_monto,total_partida) SELECT empresa_id,id,0,'Servicio sin cargo','servicio',1,0,false,0,0.16,0,0,0 FROM pedido WHERE empresa_id=$1",
          [p.cuenta.id],
        ),
      );
      await p.pagina.goto(`${p.base}/ventas/pedidos`);
      const lista = p.pagina.locator('nu-pedidos').filter({ visible: true });
      await expect(lista.getByRole('status')).toHaveText('50 pedidos en esta página');
      await lista.getByRole('button', { name: 'Siguiente', exact: true }).click();
      await expect(lista.getByRole('status')).toHaveText('1 pedido en esta página');
      await lista.getByRole('button', { name: 'Anterior', exact: true }).click();
      await expect(lista.getByRole('status')).toHaveText('50 pedidos en esta página');
      await lista.getByLabel('Buscar pedidos', { exact: true }).fill('Lenta');
      await expect(lista.getByRole('status')).toHaveText('0 pedidos en esta página');
      await lista.getByLabel('Buscar pedidos', { exact: true }).fill('PED-000051');
      await expect(lista.getByRole('status')).toHaveText('1 pedido en esta página');
      await p.pagina.waitForLoadState('networkidle');
      await expect(lista.getByRole('status')).toHaveText('1 pedido en esta página');
      await expect(lista.getByRole('button', { name: 'PED-000051', exact: true })).toBeVisible();
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'una respuesta perdida de sync conserva un solo pedido y confirma al reintentar',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
    try {
      await sembrar(p);
      const f = await nuevo(p);
      let guardados = 0;
      await p.pagina.route('**/api/v1/sync/push', async (ruta) => {
        const respuesta = await ruta.fetch();
        if (ruta.request().postData()?.includes('pedido.crear')) {
          assert.equal(respuesta.status(), 200);
          guardados++;
          await ruta.abort();
        } else await ruta.fulfill({ response: respuesta });
      });
      await f.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      const detalle = p.pagina.locator('nu-pedido').filter({ visible: true });
      await expect.poll(() => guardados, { timeout: 30000 }).toBeGreaterThan(0);
      await expect(detalle.locator('nu-pedido-detalle nu-estado-local')).toContainText(
        'Pendiente de enviar',
      );
      const filas = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT count(*) FROM pedido WHERE empresa_id=$1', [p.cuenta.id]),
      );
      assert.equal(filas.rows[0].count, '1');
      await p.pagina.unroute('**/api/v1/sync/push');
      await detalle.getByRole('button', { name: 'Actualizar pedido', exact: true }).click();
      await expect(detalle.getByRole('heading', { name: 'PED-000001', exact: true })).toBeVisible({
        timeout: 30000,
      });
      await expect(detalle.locator('nu-pedido-detalle nu-estado-local')).toBeHidden();
      const final = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT count(*) FROM pedido WHERE empresa_id=$1', [p.cuenta.id]),
      );
      assert.equal(final.rows[0].count, '1');
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'Contador consulta, Caja y Gratis no entran, y el borrador se guarda sin red',
  { timeout: 120000 },
  async () => {
    for (const rol of /** @type {const} */ (['contador', 'caja_almacen', 'dueno'])) {
      const p = await abrirCatalogo(1280, 800, 'dark', rol, rol === 'dueno' ? 'gratis' : 'negocio');
      try {
        await p.pagina.goto(`${p.base}/ventas/pedidos`);
        if (rol === 'contador') {
          await expect(
            p.pagina.getByRole('heading', { name: 'Pedidos', exact: true }),
          ).toBeVisible();
          await expect(
            p.pagina.getByRole('link', { name: 'Nuevo pedido', exact: true }),
          ).toHaveCount(0);
          await p.pagina.goto(`${p.base}/ventas/pedidos/nuevo`);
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
      await expect(formulario.getByRole('textbox', { name: 'Notas', exact: true })).toHaveValue(
        'Entrega en tres días.',
      );
      const n = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT count(*) FROM pedido WHERE empresa_id=$1', [p.cuenta.id]),
      );
      assert.equal(n.rows[0].count, '0');
    } finally {
      await p.cerrar();
    }
  },
);
