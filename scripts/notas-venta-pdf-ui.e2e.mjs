import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { registrarPdfUi, sembrarPdfUi } from './pdf-ui-prueba.mjs';
registrarPdfUi('nota_venta', 'T6.6r3');
test(
  'PDF de nota cancelada conserva total histórico y no exige saldo',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'dark', 'dueno', 'inicio');
    try {
      const id = await sembrarPdfUi(p, 'nota_venta');
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "UPDATE nota_venta SET estado='cancelada',saldo=0,cancelada_en=now(),motivo_cancelacion='Cancelación sintética' WHERE empresa_id=$1 AND id=$2",
          [p.cuenta.id, id],
        ),
      );
      await p.pagina.goto(`${p.base}/ventas/notas-venta/${id}`);
      await p.pagina.getByRole('button', { name: 'Ver PDF', exact: true }).click();
      const lector = p.pagina.locator('nu-lector-pdf');
      await lector.getByText('Texto de la página 1', { exact: true }).click();
      await expect(lector.locator('pre')).toContainText('Sin saldo exigible');
      await lector.getByRole('button', { name: 'Siguiente', exact: true }).click();
      await lector.getByText('Texto de la página 2', { exact: true }).click();
      await expect(lector.locator('pre')).toContainText('$1,392.00');
      await expect(lector.locator('pre')).not.toContainText('Cobro: Pendiente');
    } finally {
      await p.cerrar();
    }
  },
);
