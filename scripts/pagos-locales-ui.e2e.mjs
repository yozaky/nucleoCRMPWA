import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, cliente, enEmpresa } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
import { sembrarRecibos } from './pagos-descarga-fixture.mjs';
import { post } from './auth-fixture.mjs';
import { pedir } from './crm-fixture.mjs';
/** @typedef {Awaited<ReturnType<typeof abrirCatalogo>>} Prueba */
/** @param {Prueba} p @param {number} cantidad */
async function sembrar(p, cantidad = 1) {
  const c = await enEmpresa(p.cuenta.id, async () => {
    const r = await cliente.query(
      "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Papelería sintética',$2) RETURNING id",
      [p.cuenta.id, p.cuenta.membresia_id],
    );
    return /** @type {string} */ (r.rows[0].id);
  });
  return sembrarRecibos({ cuenta: p.cuenta, token: '' }, c, { cantidad, folio_base: 1 });
}
/** @param {Prueba} p */
function contarLecturas(p) {
  /** @type {string[]} */
  const lecturas = [];
  p.pagina.on('request', (r) => {
    if (
      r.method() === 'GET' &&
      /^\/api\/v1\/pagos(?:\/[0-9a-f-]{36})?$/.test(new URL(r.url()).pathname)
    )
      lecturas.push(r.url());
  });
  return lecturas;
}
test(
  'lista y detalle se reabren sin red; páginas, búsqueda y seis capturas sin GET de pagos',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio', {
      serviceWorkers: 'allow',
    });
    try {
      const ids = await sembrar(p, 52),
        lecturas = contarLecturas(p);
      await p.pagina.goto(p.base + '/cobranza/pagos');
      const lista = p.pagina.locator('nu-pagos').filter({ visible: true });
      await expect(lista.getByRole('status')).toHaveText('50 cobros en esta página', {
        timeout: 20000,
      });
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
            'nu-pagos',
            'T7.1q5',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
        }
      await lista.getByRole('button', { name: 'Siguiente', exact: true }).click();
      await expect(lista.getByRole('status')).toHaveText('2 cobros en esta página');
      await p.pagina.goto(p.base + '/cobranza/pagos/' + ids[0]);
      await expect(
        p.pagina.locator('nu-pago').getByRole('heading', { name: 'REC-000001', exact: true }),
      ).toBeVisible({ timeout: 15000 });
      await revisarPago(p.pagina, 'nu-pago', 'T7.1q5');
      await p.pagina.waitForLoadState('networkidle');
      await p.contexto.setOffline(true);
      await p.pagina.reload();
      const ficha = p.pagina.locator('nu-pago').filter({ visible: true });
      await expect(ficha.getByRole('heading', { name: 'REC-000001', exact: true })).toBeVisible();
      await expect(ficha.getByRole('button', { name: 'Cancelar cobro', exact: true })).toHaveCount(
        0,
      );
      await ficha.getByRole('link', { name: 'Volver a cobros', exact: true }).click();
      await expect(lista.getByRole('status')).toHaveText('50 cobros en esta página');
      await lista.getByRole('searchbox', { name: 'Buscar cobros', exact: true }).fill('REC-000052');
      await expect(lista.getByRole('status')).toHaveText('1 cobro en esta página');
      await p.pagina.setViewportSize({ width: 375, height: 812 });
      await lista.locator('ion-item').filter({ hasText: 'REC-000052' }).click();
      await expect(ficha.getByRole('heading', { name: 'REC-000052', exact: true })).toBeVisible();
      await expect(ficha.getByText('Papelería sintética', { exact: true })).toBeVisible();
      assert.deepEqual(lecturas, []);
    } finally {
      await p.contexto.setOffline(false);
      await p.cerrar();
    }
  },
);

test(
  'una cancelación externa llega al detalle al reconectar sin leer el recibo por REST',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(1280, 800, 'dark', 'dueno', 'inicio');
    try {
      const [id] = await sembrar(p),
        lecturas = contarLecturas(p);
      await p.pagina.goto(p.base + '/cobranza/pagos/' + id);
      const ficha = p.pagina.locator('nu-pago').filter({ visible: true });
      await expect(ficha.locator('.estado')).toHaveText('Aplicado', { timeout: 15000 });
      await p.contexto.setOffline(true);
      const correo = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT correo FROM usuario WHERE id=$1', [p.cuenta.usuario_id]),
      );
      const login = await post(
        'login',
        { correo: correo.rows[0].correo, password: 'Frase sintética segura 42' },
        { 'X-Client': 'native' },
      );
      assert.equal(login.status, 200);
      const token = (await login.json()).access_token;
      assert.equal(
        (
          await pedir('POST', `pagos/${id}/cancelar`, token, {
            version: 1,
            motivo_cancelacion: 'Cancelación sintética desde otro acceso',
          })
        ).status,
        200,
      );
      await expect(ficha.locator('.estado')).toHaveText('Aplicado');
      await p.contexto.setOffline(false);
      await ficha.getByRole('button', { name: 'Actualizar cobro', exact: true }).click();
      await expect(ficha.locator('.estado')).toHaveText('Cancelado', { timeout: 15000 });
      assert.deepEqual(lecturas, []);
    } finally {
      await p.contexto.setOffline(false);
      await p.cerrar();
    }
  },
);

for (const rol of /** @type {const} */ (['caja_almacen', 'contador']))
  test(
    `consulta local de ${rol} conserva el alcance y oculta escrituras sin red`,
    { timeout: 120000 },
    async () => {
      const p = await abrirCatalogo(768, 1024, 'light', rol, 'negocio');
      try {
        const [id] = await sembrar(p);
        await p.pagina.goto(p.base + '/cobranza/pagos/' + id);
        const ficha = p.pagina.locator('nu-pago').filter({ visible: true });
        await expect(ficha.getByRole('heading', { name: 'REC-000001', exact: true })).toBeVisible({
          timeout: 15000,
        });
        await p.contexto.setOffline(true);
        await expect(
          ficha.getByRole('button', { name: 'Cancelar cobro', exact: true }),
        ).toHaveCount(0);
        await expect(ficha.getByText('Papelería sintética', { exact: true })).toBeVisible();
      } finally {
        await p.contexto.setOffline(false);
        await p.cerrar();
      }
    },
  );
