import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, cliente, enEmpresa, revisarCatalogo } from './ui-catalogo-prueba.mjs';
import { revisarPago as revisarVista } from './ui-pagos-prueba.mjs';

test(
  'Plan muestra uso real, seis capturas accesibles y cambios de vigencia',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light');
    try {
      await p.pagina.goto(p.base + '/inicio');
      await p.pagina.locator('#inicio-plan').click();
      const vista = p.pagina.locator('nu-plan').filter({ visible: true });
      await expect(vista.getByRole('heading', { name: 'Gratis', exact: true })).toBeVisible();
      await expect(
        vista.getByRole('heading', { name: 'Cambio de plan', exact: true }),
      ).toBeVisible();
      await expect(
        vista.getByText('Solicita el cambio a la administración de Núcleo.'),
      ).toBeVisible();
      await expect(vista.locator('.limites li').first()).toContainText('1 de 1');
      await expect(vista.getByText('Límite alcanzado.', { exact: true })).toBeVisible();
      await expect(vista.getByText('No incluido', { exact: true })).toHaveCount(2);
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarVista(
            p.pagina,
            'nu-plan',
            process.argv.includes('--capturas-estilo') ? 'T-UX.2c1/plan' : 'T-UX.10',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
        }
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='crece'),estado='vencida' WHERE empresa_id=$1",
          [p.cuenta.id],
        ),
      );
      await vista.getByRole('button', { name: 'Sincronizar', exact: true }).click();
      await expect(vista.getByRole('heading', { name: 'Crece', exact: true })).toBeVisible();
      await expect(vista.getByText('Solo consulta.', { exact: true })).toBeVisible();
      await expect(vista.locator('.cifra').filter({ hasText: 'ilimitados' })).toHaveCount(2);
      await expect(vista.getByText('Invitar contador', { exact: true })).toBeVisible();
    } finally {
      await p.cerrar();
    }
  },
);

test(
  'El Dueño conserva el historial y descarga sus datos al regresar a Gratis',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio');
    try {
      await enEmpresa(p.cuenta.id, async () => {
        const quien = await cliente.query(
          `INSERT INTO cliente(empresa_id,tipo,nombre)
           SELECT $1,'persona','Cliente de historial ' || n FROM generate_series(1,21) n
           RETURNING id`,
          [p.cuenta.id],
        );
        const clienteId = quien.rows[0]?.id;
        assert.ok(clienteId);
        await cliente.query(
          `INSERT INTO cotizacion(empresa_id,cliente_id,folio,fecha_emision)
           SELECT $1,$2,'COT-' || lpad(n::text,6,'0'),'2026-11-16' FROM generate_series(31,33) n`,
          [p.cuenta.id, clienteId],
        );
        await cliente.query(
          `UPDATE suscripcion SET estado='en_gracia',inicio_en=now()-interval '45 days',
           periodo_actual_fin=now()-interval '8 days',gracia_hasta=now()-interval '1 day'
           WHERE empresa_id=$1`,
          [p.cuenta.id],
        );
      });
      await p.pagina.goto(p.base + '/ajustes/plan');
      const vista = p.pagina.locator('nu-plan').filter({ visible: true });
      await expect(vista.getByRole('heading', { name: 'Gratis', exact: true })).toBeVisible();
      await expect(
        vista.getByText('Terminó tu suscripción de pago.', { exact: false }),
      ).toBeVisible();
      const historial = vista.locator('nu-historial-negocio');
      await expect(historial.getByRole('heading', { name: 'Historial del negocio' })).toBeVisible();
      await expect(historial.locator('ion-item')).toHaveCount(20);
      await historial.getByRole('button', { name: 'Ver más registros' }).click();
      await expect(historial.locator('ion-item')).toHaveCount(21);
      await historial.locator('ion-select[label="Tipo de registro"]').click();
      await p.pagina.getByRole('radio', { name: 'Cotizaciones', exact: true }).click();
      await expect(historial.getByText('COT-000032', { exact: true })).toBeVisible();
      await expect(historial.locator('ion-item')).toHaveCount(3);
      await p.pagina.waitForLoadState('networkidle');
      await expect(p.pagina.locator('ion-toast')).toHaveCount(0);

      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarCatalogo(
            p.pagina,
            'nu-historial-negocio',
            'T-SUS.1b',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
        }

      const descarga = p.pagina.waitForEvent('download');
      await historial.getByRole('button', { name: 'Descargar datos' }).press('Enter');
      const archivo = await descarga;
      assert.equal(archivo.suggestedFilename(), 'datos-del-negocio.json');
      const ubicacion = await archivo.path();
      assert.ok(ubicacion);
      const contenido = JSON.parse(await readFile(ubicacion, 'utf8'));
      assert.equal(contenido.empresa_id, p.cuenta.id);
      assert.equal(contenido.datos.clientes.length, 21);
      assert.ok(
        contenido.datos.cotizaciones.some(
          (/** @type {{ folio: string }} */ fila) => fila.folio === 'COT-000032',
        ),
      );
      await expect(historial.getByRole('status')).toContainText('La copia está lista');
    } finally {
      await p.cerrar();
    }
  },
);

test(
  'Plan permite reintentar y retira los datos al perder la conexión',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(768, 1024, 'dark');
    try {
      await p.pagina.goto(p.base + '/ajustes/plan');
      const vista = p.pagina.locator('nu-plan').filter({ visible: true });
      await expect(vista.locator('.nombre-plan')).toHaveText('Gratis');
      await p.pagina.route('**/api/v1/empresa/suscripcion', (ruta) =>
        ruta.fulfill({ status: 500, contentType: 'application/json', body: '{}' }),
      );
      await vista.getByRole('button', { name: 'Sincronizar', exact: true }).click();
      await expect(vista.getByRole('alert')).toHaveText(
        'No se pudo completar la solicitud. Intenta más tarde.',
      );
      await expect(vista.locator('.nombre-plan')).toHaveCount(0);
      await p.pagina.unroute('**/api/v1/empresa/suscripcion');
      await vista.getByRole('button', { name: 'Sincronizar', exact: true }).click();
      await expect(vista.locator('.nombre-plan')).toHaveText('Gratis');
      await p.contexto.setOffline(true);
      await expect(vista.getByRole('status')).toContainText('Conéctate para consultar el plan');
      await expect(vista.locator('.nombre-plan')).toHaveCount(0);
      await expect(vista.getByRole('button', { name: 'Sincronizar', exact: true })).toBeDisabled();
      await p.contexto.setOffline(false);
      await expect(vista.locator('.nombre-plan')).toHaveText('Gratis');
    } finally {
      await p.contexto.setOffline(false);
      await p.cerrar();
    }
  },
);

test(
  'El vendedor no ve administración y la ruta de Plan está protegida',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(1280, 800, 'light', 'vendedor', 'inicio');
    try {
      await p.pagina.goto(p.base + '/ajustes');
      await expect(
        p.pagina.locator('nu-ajustes').getByText('Plan y uso', { exact: true }),
      ).toHaveCount(0);
      await p.pagina.goto(p.base + '/ajustes/plan');
      await expect(p.pagina).toHaveURL(/\/sin-acceso\?/);
      await expect(p.pagina.locator('nu-plan')).toHaveCount(0);
    } finally {
      await p.cerrar();
    }
  },
);
