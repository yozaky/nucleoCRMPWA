import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
const documentos = {
  cotizacion: { ruta: 'cotizaciones', prefijo: 'COT', fecha: 'fecha_emision' },
  pedido: { ruta: 'pedidos', prefijo: 'PED', fecha: 'fecha_pedido' },
  nota_venta: { ruta: 'notas-venta', prefijo: 'NV', fecha: 'fecha_emision' },
};
/** @typedef {keyof typeof documentos} TipoPdf */
/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} p @param {TipoPdf} tipo */
export async function sembrarPdfUi(p, tipo) {
  const t = documentos[tipo];
  return enEmpresa(p.cuenta.id, async () => {
    const c = await cliente.query(
      "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Cliente PDF sintético',$2) RETURNING id",
      [p.cuenta.id, p.cuenta.membresia_id],
    );
    const extras =
      tipo === 'nota_venta'
        ? ',condicion_pago,notas'
        : tipo === 'cotizacion'
          ? ',condiciones,notas_internas'
          : ',entrega_estimada,notas';
    const valores =
      tipo === 'nota_venta'
        ? ",'credito','RESERVADO SINTETICO'"
        : tipo === 'cotizacion'
          ? ",'Entrega acordada.','RESERVADO SINTETICO'"
          : ",'2026-10-25','RESERVADO SINTETICO'";
    const r = await cliente.query(
      `INSERT INTO ${tipo}(empresa_id,folio,cliente_id,vendedor_id,creado_por,${t.fecha},subtotal,impuestos_total,total${extras}) VALUES($1,$2,$3,$4,$4,'2026-10-21',1200,192,1392${valores}) RETURNING id`,
      [p.cuenta.id, t.prefijo + '-000001', c.rows[0].id, p.cuenta.membresia_id],
    );
    const id = String(r.rows[0].id);
    for (let i = 0; i < 12; i++)
      await cliente.query(
        `INSERT INTO ${tipo}_partida(empresa_id,${tipo}_id,orden,descripcion,unidad,cantidad,precio_unitario,precio_incluye_iva,descuento_pct,tasa_impuesto,importe,impuesto_monto,total_partida) VALUES($1,$2,$3,$4,'Servicio',1,100,false,0,0.16,100,16,116)`,
        [
          p.cuenta.id,
          id,
          i,
          i === 11
            ? 'Última partida sintética para PDF. Entrega acordada.'
            : `Servicio sintético ${i + 1} para PDF. Presentación y entrega acordadas.`,
        ],
      );
    if (tipo === 'pedido')
      await cliente.query("UPDATE pedido SET estado='confirmado' WHERE empresa_id=$1 AND id=$2", [
        p.cuenta.id,
        id,
      ]);
    if (tipo === 'nota_venta')
      await cliente.query(
        "UPDATE nota_venta SET estado='emitida',fecha_vencimiento='2026-11-05',clave_emision='emision_sintetica',version_emision=1,emitida_en=now(),saldo=total WHERE empresa_id=$1 AND id=$2",
        [p.cuenta.id, id],
      );
    return id;
  });
}
/** @param {import('@playwright/test').Page} pagina @param {string} tarea @param {string} nombre */
async function revisarPdf(pagina, tarea, nombre) {
  const lector = pagina.locator('nu-lector-pdf').filter({ visible: true });
  await expect(pagina.locator('ion-toast').filter({ visible: true })).toHaveCount(0, {
    timeout: 10000,
  });
  await lector.evaluate(async (el) => {
    const contenido = el.querySelector('ion-content');
    if (contenido) {
      const scroll =
        await /** @type {HTMLElement & {getScrollElement:()=>Promise<HTMLElement>}} */ (
          contenido
        ).getScrollElement();
      scroll.scrollTop = 0;
    }
    globalThis.window.scrollTo(0, 0);
  });
  const analisis = await new AxeBuilder({ page: pagina })
    .include('ion-modal')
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
  if (process.argv.includes('--capturas')) {
    const dir = path.join(RAIZ_REPOSITORIO, 'docs/capturas', tarea);
    await mkdir(dir, { recursive: true });
    await pagina.screenshot({ path: path.join(dir, nombre + '.png'), animations: 'disabled' });
  }
}
/** @param {TipoPdf} tipo @param {string} tarea */
export function registrarPdfUi(tipo, tarea) {
  const t = documentos[tipo];
  for (const [width, height] of /** @type {const} */ ([
    [375, 812],
    [768, 1024],
    [1280, 800],
  ]))
    for (const tema of /** @type {const} */ (['light', 'dark'])) {
      test(
        `${t.ruta}: PDF, páginas, zoom y descarga ${width} ${tema}`,
        { timeout: 90000 },
        async () => {
          const p = await abrirCatalogo(width, height, tema, 'dueno', 'inicio');
          /** @type {string[]} */ const errores = [];
          /** @type {string[]} */ const workers = [];
          p.pagina.on('pageerror', (e) => errores.push(e.message));
          p.pagina.on('request', (r) => {
            if (new URL(r.url()).pathname.startsWith('/pdf/')) workers.push(r.url());
          });
          try {
            const id = await sembrarPdfUi(p, tipo);
            if (tipo === 'cotizacion') {
              await p.pagina.addInitScript(() => {
                Object.defineProperty(globalThis.navigator, 'canShare', {
                  value: (/** @type {ShareData} */ datos) =>
                    datos.files?.[0]?.type === 'application/pdf',
                });
                Object.defineProperty(globalThis.navigator, 'share', {
                  value: (/** @type {ShareData} */ datos) => {
                    globalThis.document.documentElement.dataset.pdfCompartido =
                      datos.files?.[0]?.name ?? '';
                    return Promise.resolve();
                  },
                });
              });
            }
            await p.pagina.goto(`${p.base}/ventas/${t.ruta}/${id}`);
            assert.equal(workers.length, 0);
            await p.pagina.getByRole('button', { name: 'Ver PDF', exact: true }).click();
            const lector = p.pagina.locator('nu-lector-pdf');
            await expect(lector.getByText('Texto de la página 1', { exact: true })).toBeVisible();
            await expect(lector.getByRole('status').filter({ hasText: /^Página/ })).toHaveText(
              'Página 1 de 2',
            );
            assert.ok(workers.some((u) => new URL(u).origin === p.base));
            await revisarPdf(p.pagina, tarea, `pdf-${width}-${tema}`);
            await expect(lector.locator('ion-icon[name="download-outline"] svg')).toHaveCount(1);
            if (tipo === 'cotizacion') {
              await expect(lector.locator('ion-icon[name="share-social-outline"] svg')).toHaveCount(
                1,
              );
              await lector.getByRole('button', { name: 'Compartir PDF', exact: true }).click();
              await expect(lector.getByText('PDF compartido.', { exact: true })).toBeVisible();
              await expect(p.pagina.locator('html')).toHaveAttribute(
                'data-pdf-compartido',
                t.prefijo + '-000001.pdf',
              );
            }
            await lector.getByRole('button', { name: 'Siguiente', exact: true }).click();
            await expect(lector.getByText('Texto de la página 2', { exact: true })).toBeVisible();
            await lector.getByText('Texto de la página 2', { exact: true }).click();
            await expect(lector.locator('pre')).toContainText('Última partida sintética');
            await expect(lector.locator('pre')).toContainText('$1,392.00');
            await expect(lector.locator('pre')).not.toContainText('RESERVADO');
            await lector.getByRole('button', { name: 'Ampliar', exact: true }).click();
            await expect(lector.getByText('125 %', { exact: true })).toBeVisible();
            await expect(lector.locator('canvas')).toBeVisible();
            await lector.getByRole('button', { name: 'Reducir', exact: true }).click();
            const espera = p.pagina.waitForEvent('download');
            await lector.getByRole('button', { name: 'Descargar PDF', exact: true }).click();
            const descarga = await espera;
            assert.equal(descarga.suggestedFilename(), t.prefijo + '-000001.pdf');
            const destino = path.join(RAIZ_REPOSITORIO, 'tmp', 'pdf-ui-' + tipo + '.pdf');
            await descarga.saveAs(destino);
            const b = await readFile(destino);
            assert.equal(b.subarray(0, 5).toString(), '%PDF-');
            assert.match(b.toString('latin1'), /%%EOF\s*$/);
            await lector.getByRole('button', { name: 'Cerrar', exact: true }).click();
            await expect(
              p.pagina.getByRole('button', { name: 'Ver PDF', exact: true }),
            ).toBeFocused();
            assert.deepEqual(errores, []);
          } finally {
            await p.cerrar();
          }
        },
      );
    }
  test(
    `${t.ruta}: respuesta inválida conserva la vista y permite reintentar`,
    { timeout: 90000 },
    async () => {
      const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
      try {
        const id = await sembrarPdfUi(p, tipo);
        let primera = true;
        await p.pagina.route(`**/api/v1/${t.ruta}/${id}/pdf`, async (r) => {
          if (primera) {
            primera = false;
            await r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
          } else await r.continue();
        });
        await p.pagina.goto(`${p.base}/ventas/${t.ruta}/${id}`);
        await p.pagina.getByRole('button', { name: 'Ver PDF', exact: true }).click();
        await expect(p.pagina.locator('nu-boton-pdf').getByRole('alert')).toContainText(
          'PDF válido',
        );
        await expect(p.pagina.locator('nu-lector-pdf')).toHaveCount(0);
        await p.pagina.getByRole('button', { name: 'Ver PDF', exact: true }).click();
        await expect(p.pagina.getByText('Texto de la página 1', { exact: true })).toBeVisible();
      } finally {
        await p.cerrar();
      }
    },
  );
}
