import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
import { crearId } from '../packages/shared/dist/index.js';
test(
  'Inicio abre el panel diferido con cifras oficiales y seis vistas accesibles',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio');
    try {
      await enEmpresa(p.cuenta.id, async () => {
        const c = await cliente.query(
          "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Cliente sintético del panel',$2) RETURNING id",
          [p.cuenta.id, p.cuenta.membresia_id],
        );
        await cliente.query(
          "INSERT INTO nota_venta(empresa_id,cliente_id,vendedor_id,creado_por,folio,estado,fecha_emision,fecha_vencimiento,subtotal,total,saldo,clave_emision,version_emision,emitida_en) SELECT $1,$2,$3,$3,'NV-000001','emitida',(now() AT TIME ZONE zona_horaria)::date,(now() AT TIME ZONE zona_horaria)::date,1234.50,1234.50,1234.50,$4,1,now() FROM empresa WHERE id=$1",
          [p.cuenta.id, c.rows[0].id, p.cuenta.membresia_id, crearId()],
        );
      });
      await p.pagina.goto(p.base + '/inicio');
      if (process.argv.includes('--capturas-estilo'))
        for (const tema of /** @type {const} */ (['light', 'dark']))
          for (const [width, height] of /** @type {const} */ ([
            [375, 812],
            [768, 1024],
            [1280, 800],
          ])) {
            await p.pagina.setViewportSize({ width, height });
            await p.pagina.emulateMedia({ colorScheme: tema });
            await revisarPago(p.pagina, 'nu-inicio', 'T-UX.2c3/inicio', `${width}-${tema}`);
          }
      await p.pagina
        .locator('nu-inicio')
        .getByRole('link', { name: 'Ver resumen', exact: true })
        .click();
      const panel = p.pagina.locator('nu-panel').filter({ visible: true });
      await expect(panel.getByRole('heading', { name: 'Resumen', exact: true })).toBeVisible();
      await expect(panel.locator('.importe')).toHaveText('$1,234.50');
      await expect(panel.locator('.indicador').filter({ hasText: 'Por cobrar' })).toContainText(
        '$1,234.50',
      );
      await expect(p.pagina).toHaveTitle('Resumen | Núcleo');
      await expect(p.pagina).toHaveURL(p.base + '/panel');
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(
            p.pagina,
            'nu-panel',
            process.argv.includes('--capturas-estilo') ? 'T-UX.2c3/resumen' : 'T-UX.7a1',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
        }
      assert.deepEqual(await panel.getByRole('alert').allTextContents(), []);
    } finally {
      await p.cerrar();
    }
  },
);
