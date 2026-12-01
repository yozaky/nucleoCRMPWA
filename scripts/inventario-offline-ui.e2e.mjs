import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { productosStock } from './inventario-api-fixture.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
import { cuentaVerificada, empresaDelCorreo } from './auth-fixture.mjs';
/** @param {import('@playwright/test').Page} pagina */
function metas(pagina) {
  return pagina.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const r = globalThis.indexedDB.open('nu-datos');
        r.onerror = () => reject(new Error('No se pudo leer la copia sintética.'));
        r.onsuccess = () => {
          const db = r.result;
          if (!db.objectStoreNames.contains('meta')) {
            db.close();
            resolve('[]');
            return;
          }
          const t = db.transaction('meta', 'readonly'),
            s = t.objectStore('meta').getAll();
          let texto = '[]';
          s.onsuccess = () => {
            const d = /** @type {unknown} */ (s.result);
            if (Array.isArray(d))
              texto = JSON.stringify(
                d.filter(
                  (f) =>
                    f &&
                    typeof f === 'object' &&
                    'clave' in f &&
                    typeof f.clave === 'string' &&
                    f.clave.startsWith('inventario:'),
                ),
              );
          };
          t.oncomplete = () => {
            db.close();
            resolve(texto);
          };
          t.onabort = () => {
            db.close();
            reject(new Error('No se pudo leer la copia sintética.'));
          };
        };
      }),
  );
}
/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} p @param {string} almacen @param {string} producto */
async function sincronizar(p, almacen, producto) {
  await p.pagina.goto(p.base + '/inventario');
  const lista = p.pagina.locator('nu-existencias');
  await lista.getByRole('button', { name: 'Sincronizar', exact: true }).click();
  await expect(lista.getByRole('status').filter({ hasText: 'producto encontrado' })).toHaveText(
    '1 producto encontrado',
    { timeout: 20000 },
  );
  await p.pagina.goto(p.base + `/inventario/kardex?almacen_id=${almacen}&producto_id=${producto}`);
  await expect(p.pagina.locator('nu-kardex').getByRole('status')).toContainText('movimiento');
}
/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} p @param {string} almacen @param {string} producto @param {string|null} costo */
async function capturar(p, almacen, producto, costo = null) {
  await p.pagina.goto(
    p.base + `/inventario/movimientos/nuevo?almacen_id=${almacen}&producto_id=${producto}`,
  );
  const f = p.pagina.locator('nu-movimiento-formulario').filter({ visible: true });
  await expect(f.getByRole('button', { name: 'Registrar movimiento', exact: true })).toBeEnabled();
  await f.getByLabel('Cantidad', { exact: true }).fill('0.001');
  if (costo !== null) await f.getByLabel('Costo unitario (opcional)', { exact: true }).fill(costo);
  await f.getByRole('textbox', { name: 'Motivo', exact: true }).fill('Entrada pendiente sintética');
  await f.getByRole('button', { name: 'Registrar movimiento', exact: true }).click();
  await expect(f.getByRole('alert')).toBeVisible();
  return f;
}
test(
  'PWA recarga sin red, conserva kardex y existencias y distingue consultas no descargadas',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio', {
      serviceWorkers: 'allow',
    });
    try {
      const s = await productosStock(p, 1, '0', '0.001');
      assert.ok(s.ids[0]);
      const producto = s.ids[0];
      await enEmpresa(p.cuenta.id, async () => {
        for (let n = 0; n < 51; n++)
          await cliente.query(
            "INSERT INTO movimiento_inventario(empresa_id,almacen_id,producto_id,tipo,cantidad,costo_unitario,motivo,clave_idempotencia,ocurrio_en,creado_por) VALUES($1,$2,$3,'entrada',0.001,2.01,$4,$4,now(),$5)",
            [p.cuenta.id, s.almacen_id, producto, 'Entrada sintética ' + n, p.cuenta.membresia_id],
          );
        await cliente.query(
          'UPDATE existencia SET cantidad=0.052 WHERE empresa_id=$1 AND producto_id=$2',
          [p.cuenta.id, producto],
        );
      });
      await sincronizar(p, s.almacen_id, producto);
      let k = p.pagina.locator('nu-kardex').filter({ visible: true });
      await k.getByRole('button', { name: 'Siguiente', exact: true }).click();
      await expect(k.getByRole('status')).toHaveText('2 movimientos en esta página');
      await k
        .locator('cdk-virtual-scroll-viewport')
        .getByRole('link', { name: 'Entrada', exact: true })
        .last()
        .click();
      await expect(
        p.pagina
          .locator('nu-kardex')
          .filter({ visible: true })
          .getByRole('heading', { name: 'Detalle del movimiento', exact: true }),
      ).toBeVisible();
      await expect(
        p.pagina.locator('nu-kardex').filter({ visible: true }).locator('dl'),
      ).toContainText('0.052');
      await p.contexto.setOffline(true);
      await p.pagina.reload();
      k = p.pagina.locator('nu-kardex').filter({ visible: true });
      await expect(k.getByRole('status').filter({ hasText: 'Historia guardada' })).toBeVisible();
      await expect(k.locator('dl')).toContainText('0.052');
      await k.getByRole('link', { name: 'Ver kardex de este producto', exact: true }).click();
      k = p.pagina.locator('nu-kardex').filter({ visible: true });
      await expect(
        k.getByRole('status').filter({ hasText: 'movimientos en esta página' }),
      ).toHaveText('50 movimientos en esta página');
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of [
          [375, 812],
          [768, 1024],
          [1280, 800],
        ]) {
          await p.pagina.setViewportSize({ width: width ?? 375, height: height ?? 812 });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(
            p.pagina,
            'nu-kardex',
            'T7.5i',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
        }
      await k.getByRole('button', { name: 'Siguiente', exact: true }).click();
      await expect(
        k.getByRole('status').filter({ hasText: 'movimientos en esta página' }),
      ).toHaveText('2 movimientos en esta página');
      await k.getByLabel('Buscar en motivos', { exact: true }).fill('Consulta nunca descargada');
      await expect(k.getByRole('alert')).toContainText('no está guardada');
      await k.getByRole('button', { name: 'Quitar búsqueda', exact: true }).click();
      await expect(
        k.getByRole('status').filter({ hasText: 'movimientos en esta página' }),
      ).toHaveText('50 movimientos en esta página');
      await k.getByRole('link', { name: 'Volver a Inventario', exact: true }).click();
      await expect(p.pagina).toHaveURL(p.base + '/inventario');
      await expect(
        p.pagina
          .locator('nu-existencias')
          .getByRole('heading', { name: 'Inventario', exact: true }),
      ).toBeVisible();
      await p.pagina.reload();
      const lista = p.pagina.locator('nu-existencias');
      await expect(lista.getByRole('status').filter({ hasText: 'producto encontrado' })).toHaveText(
        '1 producto encontrado',
      );
      await expect(lista.getByRole('list', { name: 'Galería de existencias' })).toContainText(
        '0.052',
      );
      await expect(lista.getByRole('button', { name: 'Sincronizar', exact: true })).toBeDisabled();
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'intento incierto sobrevive recarga sin red y solo se confirma al recuperar conexión',
  { timeout: 180000 },
  async () => {
    let cortar = false;
    const p = await abrirCatalogo(375, 812, 'dark', 'dueno', 'negocio', {
      serviceWorkers: 'allow',
      cortarRespuestaApi: (ruta, codigo) => {
        if (ruta.endsWith('/inventario/entradas') && codigo === 201) {
          cortar = true;
          return true;
        }
        return cortar && ruta.endsWith('/inventario/comprobar') && codigo === 200;
      },
    });
    try {
      const s = await productosStock(p, 1, '0', '0.001');
      assert.ok(s.ids[0]);
      await sincronizar(p, s.almacen_id, s.ids[0]);
      await capturar(p, s.almacen_id, s.ids[0]);
      await p.contexto.setOffline(true);
      await p.pagina.reload();
      const f = p.pagina.locator('nu-movimiento-formulario').filter({ visible: true });
      await expect(f.getByText('Hay una captura por comprobar.', { exact: false })).toBeVisible();
      await expect(
        f.getByRole('button', { name: 'Comprobar registro', exact: true }),
      ).toBeDisabled();
      await expect(
        f.getByRole('button', { name: 'Reintentar misma captura', exact: true }),
      ).toHaveCount(0);
      cortar = false;
      await p.contexto.setOffline(false);
      await expect(f.getByRole('button', { name: 'Comprobar registro', exact: true })).toBeEnabled({
        timeout: 20000,
      });
      await f.getByRole('button', { name: 'Comprobar registro', exact: true }).click();
      await expect(f.getByRole('status')).toHaveText('Movimiento registrado.');
      const r = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT count(*)::int total FROM movimiento_inventario WHERE empresa_id=$1', [
          p.cuenta.id,
        ]),
      );
      assert.equal(r.rows[0].total, 2);
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'perder costos retira copias y costo pendiente sin perder la clave de recuperación',
  { timeout: 120000 },
  async () => {
    let cortar = false;
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio', {
      cortarRespuestaApi: (ruta, codigo) => {
        if (ruta.endsWith('/inventario/entradas') && codigo === 201) {
          cortar = true;
          return true;
        }
        return cortar && ruta.endsWith('/inventario/comprobar') && codigo === 200;
      },
    });
    try {
      const s = await productosStock(p, 1, '0', '0.001');
      assert.ok(s.ids[0]);
      await sincronizar(p, s.almacen_id, s.ids[0]);
      await capturar(p, s.almacen_id, s.ids[0], '987.65');
      assert.ok(String(await metas(p.pagina)).includes('987.65'));
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave='caja_almacen') WHERE id=$1",
          [p.cuenta.membresia_id],
        ),
      );
      await p.pagina.reload();
      const f = p.pagina.locator('nu-movimiento-formulario').filter({ visible: true });
      await expect(
        f.getByRole('button', { name: 'Comprobar registro', exact: true }),
      ).toBeVisible();
      await expect(f.getByLabel('Costo unitario (opcional)', { exact: true })).toHaveCount(0);
      const guardado = String(await metas(p.pagina));
      assert.equal(guardado.includes('987.65'), false);
      assert.equal(guardado.includes('inventario:kardex:'), false);
      assert.ok(guardado.includes('inventario:intencion'));
      cortar = false;
      await f.getByRole('button', { name: 'Comprobar registro', exact: true }).click();
      await expect(f.getByRole('status')).toContainText('captura anterior');
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'cerrar sesión retira la historia y otra cuenta no reutiliza la copia anterior',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio');
    try {
      const s = await productosStock(p, 1, '0', '0.001');
      assert.ok(s.ids[0]);
      await sincronizar(p, s.almacen_id, s.ids[0]);
      assert.ok(String(await metas(p.pagina)).includes('inventario:kardex:'));
      const nueva = await cuentaVerificada(),
        cuenta = await empresaDelCorreo(nueva.correo);
      assert.ok(cuenta);
      await enEmpresa(cuenta.id, () =>
        cliente.query(
          "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='negocio') WHERE empresa_id=$1",
          [cuenta.id],
        ),
      );
      await p.pagina.goto(p.base + '/ajustes');
      await p.pagina.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
      await expect(
        p.pagina.getByRole('heading', { name: 'Iniciar sesión', exact: true }),
      ).toBeVisible();
      assert.equal(await metas(p.pagina), '[]');
      await p.pagina.getByLabel('Correo electrónico', { exact: true }).fill(nueva.correo);
      await p.pagina.getByLabel('Contraseña', { exact: true }).fill(nueva.password);
      await p.pagina.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
      await expect(p.pagina.getByRole('heading', { name: 'Inicio', exact: true })).toBeVisible();
      await p.pagina.goto(
        p.base + `/inventario/kardex?almacen_id=${s.almacen_id}&producto_id=${s.ids[0]}`,
      );
      const k = p.pagina.locator('nu-kardex');
      await expect(k.getByRole('alert')).toBeVisible();
      await expect(
        k.getByRole('heading', { name: 'Artículo sintético 000', exact: true }),
      ).toHaveCount(0);
      assert.equal(await metas(p.pagina), '[]');
    } finally {
      await p.cerrar();
    }
  },
);
