import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
const selector = 'nu-bitacora';
test(
  'bitácora filtra, pagina sin perder bigint y muestra seis vistas accesibles',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light');
    try {
      const base = 9007199254741000n + BigInt(Date.now()) * 100n;
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "INSERT INTO bitacora_auditoria(id,empresa_id,usuario_id,accion,entidad_tipo) SELECT $1::bigint+n,$2,$3,'actualizar','cliente_bloqueo' FROM generate_series(1,51) n",
          [base.toString(), p.cuenta.id, p.cuenta.usuario_id],
        ),
      );
      await p.pagina.goto(p.base + '/ajustes');
      await p.pagina.getByText('Historial de movimientos', { exact: true }).click();
      await expect(p.pagina).toHaveURL(p.base + '/ajustes/bitacora');
      await expect(p.pagina).toHaveTitle('Historial de movimientos | Núcleo');
      const panel = p.pagina.locator(selector),
        tipo = panel.getByRole('textbox', { name: 'Tipo de registro (opcional)', exact: true });
      await tipo.fill('cliente_bloqueo');
      await panel.getByRole('button', { name: 'Consultar movimientos', exact: true }).click();
      await expect(panel.locator('.historial-movil ion-item')).toHaveCount(50);
      await expect(panel.locator('.historial-movil')).toContainText((base + 51n).toString());
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await expect(panel.locator('table')).toHaveCount(width < 768 ? 0 : 1);
          await expect(panel.locator('.historial-movil')).toHaveCount(width < 768 ? 1 : 0);
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(
            p.pagina,
            selector,
            'T-UX.8c3',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
        }
      await panel.getByRole('button', { name: 'Más antiguos', exact: true }).click();
      await expect(panel.locator('tbody tr')).toHaveCount(1);
      await expect(panel.locator('tbody')).toContainText((base + 1n).toString());
      await panel.getByRole('button', { name: 'Más recientes', exact: true }).click();
      await expect(panel.locator('tbody tr')).toHaveCount(50);
      await tipo.fill('TIPO INVALIDO');
      await panel.getByRole('button', { name: 'Consultar movimientos', exact: true }).click();
      await expect(panel.getByRole('alert')).toContainText('Revisa el tipo');
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'contador consulta y vendedor no tiene acceso; sin red conserva lectura',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'dark', 'contador', 'negocio');
    try {
      await p.pagina.goto(p.base + '/ajustes/bitacora');
      const panel = p.pagina.locator(selector);
      await expect(
        panel.getByRole('heading', { name: 'Historial de movimientos', exact: true }),
      ).toBeVisible();
      await expect(
        panel.getByRole('button', { name: 'Consultar movimientos', exact: true }),
      ).toBeEnabled();
      await p.contexto.setOffline(true);
      await expect(
        panel.getByRole('button', { name: 'Consultar movimientos', exact: true }),
      ).toBeDisabled();
    } finally {
      await p.cerrar();
    }
    const v = await abrirCatalogo(375, 812, 'light', 'vendedor');
    try {
      await v.pagina.goto(v.base + '/ajustes/bitacora');
      await expect(v.pagina).not.toHaveURL(/\/ajustes\/bitacora$/);
      await expect(v.pagina.locator(selector)).toHaveCount(0);
    } finally {
      await v.cerrar();
    }
  },
);
