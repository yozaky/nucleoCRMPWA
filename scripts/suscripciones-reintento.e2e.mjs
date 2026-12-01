import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { revisar } from './ui-cotizaciones-prueba.mjs';

test(
  'el dueño reenvía una captura rechazada tras recuperar cupo de clientes',
  { timeout: 120_000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light');
    try {
      await p.pagina.goto(p.base + '/clientes');
      const lista = p.pagina.locator('nu-clientes').filter({ visible: true });
      await expect(lista.getByRole('status')).toHaveText('0 clientes encontrados');
      await p.pagina.goto(p.base + '/clientes/nuevo');
      const formulario = p.pagina.locator('nu-cliente-formulario').filter({ visible: true });
      const nombre = 'Comercio sintético sin cupo';
      await formulario.getByRole('textbox', { name: 'Nombre', exact: true }).fill(nombre);
      await p.contexto.setOffline(true);
      await formulario.getByRole('button', { name: 'Guardar cliente', exact: true }).click();
      await expect(formulario.getByRole('status')).toContainText(
        'Cliente guardado en este dispositivo.',
      );

      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          `INSERT INTO cliente(empresa_id,tipo,nombre)
       SELECT $1,'persona','Cliente de prueba ' || n FROM generate_series(1,30) n`,
          [p.cuenta.id],
        ),
      );
      await p.contexto.setOffline(false);
      const operaciones = async () => {
        const filas = await enEmpresa(p.cuenta.id, () =>
          cliente.query(
            "SELECT op_id, reemplaza_op_id, resultado, codigo_error FROM operacion_sync WHERE empresa_id=$1 AND tipo='cliente.crear' ORDER BY recibida_en",
            [p.cuenta.id],
          ),
        );
        return filas.rows;
      };
      await expect
        .poll(async () => (await operaciones())[0]?.codigo_error, { timeout: 25_000 })
        .toBe('LIMITE_DEL_PLAN');
      const [rechazo] = await operaciones();
      await p.pagina.goto(p.base + '/sincronizacion');
      const revision = p.pagina.locator('nu-revision-sync').filter({ visible: true });
      const reenviar = revision.getByRole('button', { name: 'Reenviar', exact: true });
      await expect(
        revision.getByText('Uso: 30. Máximo: 30.', { exact: false }).filter({ visible: true }),
      ).toBeVisible();
      await expect(reenviar).toBeVisible();

      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await expect(reenviar).toBeVisible();
          await expect(p.pagina.locator('ion-toast')).toHaveCount(0, { timeout: 8_000 });
          await revisar(
            p.pagina,
            'nu-revision-sync',
            (tema === 'light' ? 'claro' : 'oscuro') + `-${width}x${height}`,
            'T-SUS.6fb2',
          );
        }

      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          `INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor)
       SELECT empresa_id,id,'limite','clientes',31 FROM suscripcion WHERE empresa_id=$1`,
          [p.cuenta.id],
        ),
      );
      await reenviar.click();
      await expect.poll(async () => (await operaciones()).length, { timeout: 25_000 }).toBe(2);
      const [original, substituta] = await operaciones();
      assert.deepEqual(original, rechazo);
      assert.equal(substituta.resultado, 'ok');
      assert.equal(substituta.reemplaza_op_id, original.op_id);
      const encontrados = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT id FROM cliente WHERE empresa_id=$1 AND nombre=$2', [
          p.cuenta.id,
          nombre,
        ]),
      );
      assert.equal(encontrados.rowCount, 1);
    } finally {
      await p.cerrar();
    }
  },
);
