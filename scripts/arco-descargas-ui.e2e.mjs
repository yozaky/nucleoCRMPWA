import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
import { cuentaArco, confirmarArco } from './arco-ui-prueba.mjs';
import { crearArco, entradaArco, rutaArco } from './arco-fixture.mjs';
import { pedir } from './crm-fixture.mjs';
const selector = 'nu-arco-detalle';
function diferido() {
  let resolver = () => {};
  const promesa = new Promise((r) => (resolver = () => r(undefined)));
  return { promesa, resolver: () => resolver() };
}
test('un PDF retenido no abre después de abandonar la solicitud', { timeout: 90000 }, async () => {
  const p = await abrirCatalogo(375, 812, 'light'),
    recibida = diferido(),
    liberar = diferido(),
    terminada = diferido();
  try {
    const f = await preparar(p);
    await p.pagina.goto(p.base + '/ajustes/solicitudes-datos/' + f.entrada.id);
    await p.contexto.route('**/api/v1/clientes/*/exportar-datos/pdf', async (r) => {
      const respuesta = await r.fetch();
      recibida.resolver();
      await liberar.promesa;
      try {
        await r.fulfill({ response: respuesta });
      } finally {
        terminada.resolver();
      }
    });
    const panel = p.pagina.locator(selector);
    await panel.getByRole('button', { name: 'Ver copia PDF', exact: true }).click();
    await confirmarArco(p.pagina, 'Preparar PDF');
    await recibida.promesa;
    await panel.getByRole('link', { name: 'Volver a solicitudes', exact: true }).click();
    await expect(p.pagina.locator('nu-arco-lista h1')).toHaveText('Solicitudes de datos');
    liberar.resolver();
    await terminada.promesa;
    await expect(p.pagina.locator('nu-pdf-vista')).toHaveCount(0);
  } finally {
    liberar.resolver();
    await p.cerrar();
  }
});
/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} p */
async function preparar(p) {
  const cuenta = await cuentaArco(p),
    f = await crearArco(cuenta, cuenta.cliente_id);
  assert.equal(
    (
      await pedir('PATCH', rutaArco + '/' + f.entrada.id, cuenta.token, {
        version: 1,
        accion: 'verificar_identidad',
        confirmada: true,
        motivo: 'Revisión presencial declarada',
      })
    ).status,
    200,
  );
  return { ...cuenta, ...f };
}
test(
  'dueño Gratis descarga JSON y abre PDF; periodo, teclado y seis vistas accesibles',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light');
    try {
      const f = await preparar(p);
      await p.pagina.goto(p.base + '/ajustes/solicitudes-datos/' + f.entrada.id);
      const panel = p.pagina.locator(selector);
      await expect(
        panel.getByRole('button', { name: 'Descargar JSON', exact: true }),
      ).toBeEnabled();
      const descarga = p.pagina.waitForEvent('download');
      await panel.getByRole('button', { name: 'Descargar JSON', exact: true }).focus();
      await panel.getByRole('button', { name: 'Descargar JSON', exact: true }).press('Enter');
      await confirmarArco(p.pagina, 'Descargar JSON');
      const archivo = await descarga;
      assert.equal(archivo.suggestedFilename(), 'datos-cliente.json');
      const destino = await archivo.path();
      assert.ok(destino);
      const datos = JSON.parse(await readFile(destino, 'utf8'));
      assert.equal(datos.cliente.id, f.cliente_id);
      assert.ok(datos.exclusiones.length);
      await panel.getByRole('button', { name: 'Ver copia PDF', exact: true }).click();
      await confirmarArco(p.pagina, 'Preparar PDF');
      const lector = p.pagina.locator('nu-lector-pdf');
      await expect(
        lector.getByRole('heading', { name: 'Vista previa PDF', exact: true }),
      ).toBeVisible();
      await expect(lector.locator('canvas')).toBeVisible({ timeout: 30000 });
      await expect(lector.locator('.nombre')).toHaveText('datos-cliente.pdf');
      await lector.getByRole('button', { name: 'Cerrar', exact: true }).click();
      await expect(lector).toBeHidden();
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(p.pagina, selector, 'T8.4i1');
          if (process.argv.includes('--capturas')) {
            await panel
              .getByRole('heading', { name: 'Copia de acceso', exact: true })
              .evaluate((el) => el.scrollIntoView({ block: 'start' }));
            await mkdir(new URL('../docs/capturas/T8.4i1/', import.meta.url), { recursive: true });
            await p.pagina.screenshot({
              path: fileURLToPath(
                new URL(
                  `../docs/capturas/T8.4i1/${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}.png`,
                  import.meta.url,
                ),
              ),
              animations: 'disabled',
            });
          }
        }
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'sin identidad bloquea exportar; consulta vencida permite copia y un fallo conserva fechas',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'dark');
    try {
      const c = await cuentaArco(p),
        f = await crearArco(c, c.cliente_id);
      await p.pagina.goto(p.base + '/ajustes/solicitudes-datos/' + f.entrada.id);
      const panel = p.pagina.locator(selector);
      await expect(
        panel.getByRole('button', { name: 'Descargar JSON', exact: true }),
      ).toBeDisabled();
      assert.equal(
        (
          await pedir('PATCH', rutaArco + '/' + f.entrada.id, c.token, {
            version: 1,
            accion: 'verificar_identidad',
            confirmada: true,
            motivo: 'Revisión declarada',
          })
        ).status,
        200,
      );
      await enEmpresa(p.cuenta.id, () =>
        cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
      );
      await p.pagina.reload();
      await expect(
        panel.getByRole('button', { name: 'Descargar JSON', exact: true }),
      ).toBeEnabled();
      await panel
        .locator('ion-input[label="Documentos desde (opcional)"] input')
        .fill('2026-10-01');
      await p.contexto.route('**/api/v1/clientes/*/exportar-datos', (r) =>
        r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }),
      );
      await panel.getByRole('button', { name: 'Descargar JSON', exact: true }).click();
      await confirmarArco(p.pagina, 'Descargar JSON');
      await expect(panel.getByRole('alert')).toBeVisible();
      await expect(
        panel.locator('ion-input[label="Documentos desde (opcional)"] input'),
      ).toHaveValue('2026-10-01');
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'rectificación abre el formulario existente sin resolver la solicitud',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light');
    try {
      const c = await cuentaArco(p),
        e = await entradaArco(c, c.cliente_id, 'rectificacion');
      assert.equal((await pedir('POST', rutaArco, c.token, e)).status, 201);
      assert.equal(
        (
          await pedir('PATCH', rutaArco + '/' + e.id, c.token, {
            version: 1,
            accion: 'verificar_identidad',
            confirmada: true,
            motivo: 'Revisión declarada',
          })
        ).status,
        200,
      );
      await p.pagina.goto(p.base + '/ajustes/solicitudes-datos/' + e.id);
      await p.pagina
        .locator(selector)
        .getByRole('button', { name: 'Abrir rectificación', exact: true })
        .click();
      await confirmarArco(p.pagina, 'Abrir rectificación');
      await expect(p.pagina).toHaveURL(p.base + '/clientes/' + c.cliente_id + '/editar');
      await expect(p.pagina.getByRole('textbox', { name: 'Nombre', exact: true })).toHaveValue(
        'Titular sintético ARCO',
        { timeout: 30000 },
      );
      const r = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT estado FROM solicitud_arco WHERE id=$1', [e.id]),
      );
      assert.equal(r.rows[0].estado, 'recibida');
    } finally {
      await p.cerrar();
    }
  },
);
