import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { capturarVentaCobro } from './ui-venta-cobro-prueba.mjs';
import { syncPushEntradaSchema } from '../packages/shared/dist/index.js';

for (const tema of /** @type {const} */ (['light', 'dark']))
  test(
    'venta y cobro sin red sobreviven respuestas perdidas y dos recargas: ' + tema,
    { timeout: 180000 },
    async () => {
      /** @type {Set<string>} */ const cortadas = new Set();
      /** @type {Map<string,Set<string>>} */ const identidades = new Map();
      /** @type {Map<string,number>} */ const intentos = new Map();
      const p = await abrirCatalogo(375, 812, tema, 'dueno', 'negocio', {
        serviceWorkers: 'allow',
        cortarRespuestaApi: (ruta, codigo, datos) => {
          if (ruta !== '/api/v1/sync/push' || codigo !== 200) return false;
          const e = syncPushEntradaSchema.parse(datos);
          const tipos = e.operaciones.map((o) => o.tipo);
          for (const op of e.operaciones) {
            const ids = identidades.get(op.tipo) ?? new Set();
            ids.add(op.op_id);
            identidades.set(op.tipo, ids);
            intentos.set(op.tipo, (intentos.get(op.tipo) ?? 0) + 1);
          }
          for (const tipo of ['nota_venta.emitir', 'pago.registrar'])
            if (tipos.includes(tipo) && !cortadas.has(tipo)) {
              cortadas.add(tipo);
              return true;
            }
          return false;
        },
      });
      try {
        const s = await capturarVentaCobro(p);
        await p.pagina.reload();
        let d = p.pagina.locator('nu-pago').filter({ visible: true });
        await expect(d.getByRole('heading', { name: 'Recibo local', exact: true })).toBeVisible({
          timeout: 30000,
        });
        const vacia = await enEmpresa(p.cuenta.id, () =>
          cliente.query(
            'SELECT (SELECT count(*)::int FROM nota_venta WHERE empresa_id=$1)notas,(SELECT count(*)::int FROM pago WHERE empresa_id=$1)pagos',
            [p.cuenta.id],
          ),
        );
        assert.deepEqual(vacia.rows, [{ notas: 0, pagos: 0 }]);
        await p.contexto.setOffline(false);
        await d.getByRole('button', { name: 'Actualizar cobro', exact: true }).click();
        await expect.poll(() => cortadas.has('nota_venta.emitir'), { timeout: 45000 }).toBe(true);
        await p.pagina.reload();
        await expect.poll(() => cortadas.has('pago.registrar'), { timeout: 45000 }).toBe(true);
        await p.pagina.reload();
        d = p.pagina.locator('nu-pago').filter({ visible: true });
        await expect(d.getByRole('heading', { name: 'REC-000001', exact: true })).toBeVisible({
          timeout: 45000,
        });
        await expect(d.getByText('Aplicado', { exact: true })).toBeVisible();
        await expect
          .poll(async () => {
            const r = await enEmpresa(p.cuenta.id, () =>
              cliente.query(
                'SELECT saldo_cache::text saldo FROM cliente WHERE empresa_id=$1 AND id=$2',
                [p.cuenta.id, s.cliente_id],
              ),
            );
            return r.rows[0]?.saldo;
          })
          .toBe('100.00');
        const r = await enEmpresa(p.cuenta.id, () =>
          cliente.query(
            `SELECT
    (SELECT count(*)::int FROM nota_venta WHERE empresa_id=$1)notas,
    (SELECT count(*)::int FROM pago WHERE empresa_id=$1)pagos,
    (SELECT count(*)::int FROM pago_aplicacion WHERE empresa_id=$1)aplicaciones,
    (SELECT count(*)::int FROM movimiento_inventario WHERE empresa_id=$1)movimientos,
    (SELECT cantidad::text FROM existencia WHERE empresa_id=$1)stock,
    (SELECT total::text FROM nota_venta WHERE empresa_id=$1)total,
    (SELECT total_pagado::text FROM nota_venta WHERE empresa_id=$1)pagado,
    (SELECT saldo::text FROM nota_venta WHERE empresa_id=$1)saldo,
    (SELECT id::text FROM pago WHERE empresa_id=$1)pago_id,
    (SELECT id::text FROM nota_venta WHERE empresa_id=$1)nota_id`,
            [p.cuenta.id],
          ),
        );
        assert.deepEqual(r.rows, [
          {
            notas: 1,
            pagos: 1,
            aplicaciones: 1,
            movimientos: 1,
            stock: '-1.500',
            total: '156.60',
            pagado: '56.60',
            saldo: '100.00',
            pago_id: s.pago_id,
            nota_id: s.nota_id,
          },
        ]);
        assert.deepEqual([...cortadas].sort(), ['nota_venta.emitir', 'pago.registrar']);
        for (const tipo of cortadas) {
          assert.equal(identidades.get(tipo)?.size, 1);
          assert.ok((intentos.get(tipo) ?? 0) >= 2);
        }
      } finally {
        await p.cerrar();
      }
    },
  );
