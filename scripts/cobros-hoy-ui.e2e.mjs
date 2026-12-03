import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} p @param {number} [cantidad] @param {'MXN'|'USD'} [monedaInicial] */
async function sembrar(p, cantidad = 1, monedaInicial = 'MXN') {
  return enEmpresa(p.cuenta.id, async () => {
    const ids = [];
    for (let n = 1; n <= cantidad; n++) {
      const nombre = 'Papelería sintética ' + String(n).padStart(3, '0');
      const c = await cliente.query(
        "INSERT INTO cliente(empresa_id,tipo,nombre,telefono,responsable_id,saldo_cache) VALUES($1,'persona',$2,'+525555555555',$3,100.01) RETURNING id",
        [p.cuenta.id, nombre, p.cuenta.membresia_id],
      );
      const nota = await cliente.query(
        'INSERT INTO nota_venta(empresa_id,cliente_id,vendedor_id,folio,fecha_emision,subtotal,total,creado_por,moneda) SELECT $1,$2,$3,$4,(now() AT TIME ZONE zona_horaria)::date,100.01,100.01,$3,$5 FROM empresa WHERE id=$1 RETURNING id',
        [
          p.cuenta.id,
          c.rows[0].id,
          p.cuenta.membresia_id,
          'NV-' + String(n).padStart(6, '0'),
          n === 1 ? monedaInicial : 'MXN',
        ],
      );
      await cliente.query(
        "INSERT INTO nota_venta_partida(empresa_id,nota_venta_id,orden,descripcion,unidad,cantidad,precio_unitario,precio_incluye_iva,descuento_pct,tasa_impuesto,exento,importe,impuesto_monto,total_partida) VALUES($1,$2,0,'Servicio sintético','Servicio',1,100.01,false,0,0,true,100.01,0,100.01)",
        [p.cuenta.id, nota.rows[0].id],
      );
      await cliente.query(
        "UPDATE nota_venta SET estado='emitida',fecha_vencimiento=fecha_emision,saldo=total,clave_emision='aviso-'||folio,version_emision=version,emitida_en=now() WHERE empresa_id=$1 AND id=$2",
        [p.cuenta.id, nota.rows[0].id],
      );
      const r = await cliente.query(
        "INSERT INTO recordatorio_cobro(empresa_id,nota_venta_id,cliente_id,destinatario_id,programado_para,tipo,estado,mensaje_sugerido) SELECT $1,$2,$3,$4,(now() AT TIME ZONE zona_horaria)::date,'vence_hoy','notificado','Mensaje histórico sintético.' FROM empresa WHERE id=$1 RETURNING id",
        [p.cuenta.id, nota.rows[0].id, c.rows[0].id, p.cuenta.membresia_id],
      );
      ids.push({
        id: String(r.rows[0].id),
        cliente_id: String(c.rows[0].id),
        nota_id: String(nota.rows[0].id),
        nombre,
      });
    }
    return ids;
  });
}
test(
  'lista por cursor, búsqueda, mensaje, WhatsApp manual y confirmación con capturas y axe',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
    /** @type {string[]} */
    const enlaces = [];
    try {
      const ids = await sembrar(p, 52, 'USD');
      assert.ok(ids[0]);
      await p.pagina.goto(p.base + '/cobranza');
      await p.pagina.getByRole('link', { name: 'Cobros de hoy', exact: true }).click();
      const lista = p.pagina.locator('nu-cobros-hoy');
      await expect(
        lista.getByRole('status').filter({ hasText: 'recordatorios en esta página' }),
      ).toHaveText('50 recordatorios en esta página');
      await p.pagina.waitForLoadState('networkidle');
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await expect(p.pagina.locator('nu-cobros-hoy table')).toHaveCount(width < 768 ? 0 : 1);
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(
            p.pagina,
            'nu-cobros-hoy',
            'T-NEG.2g',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
        }
      await p.pagina.setViewportSize({ width: 375, height: 812 });
      await p.pagina.emulateMedia({ colorScheme: 'light' });
      await lista.getByRole('button', { name: 'Siguiente', exact: true }).click();
      await expect(
        lista.getByRole('status').filter({ hasText: 'recordatorios en esta página' }),
      ).toHaveText('2 recordatorios en esta página');
      await lista.getByRole('button', { name: 'Anterior', exact: true }).click();
      await lista
        .getByLabel('Buscar cliente o folio', { exact: true })
        .fill('Papelería sintética 052');
      await expect(
        lista.getByRole('status').filter({ hasText: 'recordatorio en esta página' }),
      ).toHaveText('1 recordatorio en esta página');
      await lista.getByLabel('Buscar cliente o folio', { exact: true }).fill('');
      await expect(
        lista.getByRole('status').filter({ hasText: 'recordatorios en esta página' }),
      ).toHaveText('50 recordatorios en esta página');
      await lista.locator('.movil ion-item').filter({ hasText: ids[0].nombre }).click();
      let modal = p.pagina.locator('ion-modal.nu-modal-compacto');
      await expect(modal.getByText('Saldo actual al consultar', { exact: true })).toBeVisible();
      await expect(modal.getByText(/USD\s+100\.01/).first()).toBeVisible();
      await revisarPago(p.pagina, 'ion-modal.nu-modal-compacto', 'T-UX.7a4b1/hoy', null);
      await expect(modal.getByRole('link', { name: 'Ver estado de cuenta' })).toHaveAttribute(
        'href',
        new RegExp(ids[0].cliente_id + '\\?moneda=USD$'),
      );
      // Este destino se responde dentro del navegador; no se contacta WhatsApp ni a personas.
      await p.pagina.route('https://wa.me/**', async (ruta) => {
        assert.equal(ruta.request().isNavigationRequest(), true);
        enlaces.push(ruta.request().url());
        await ruta.fulfill({
          status: 200,
          contentType: 'text/plain',
          body: 'Destino sintético de WhatsApp.',
        });
      });
      await modal.getByRole('button', { name: 'Enviar por WhatsApp', exact: true }).click();
      await expect.poll(() => enlaces.length).toBe(1);
      assert.match(new URL(enlaces[0] ?? '').searchParams.get('text') ?? '', /USD\s+100\.01/);
      assert.equal(new URL(enlaces[0] ?? '').pathname, '/525555555555');
      // La solicitud externa ya fue interceptada; retoma el origen local de la prueba.
      await p.pagina.goto(p.base + '/cobranza/hoy');
      await expect(
        lista.getByRole('heading', { name: 'Cobros de hoy', exact: true }),
      ).toBeVisible();
      const anterior = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT estado,version FROM recordatorio_cobro WHERE id=$1', [ids[0]?.id]),
      );
      assert.deepEqual(anterior.rows, [{ estado: 'notificado', version: 1 }]);
      await lista.locator('.movil ion-item').filter({ hasText: ids[0].nombre }).click();
      modal = p.pagina.locator('ion-modal.nu-modal-compacto');
      await modal.getByRole('link', { name: 'Registrar cobro', exact: true }).click();
      const formulario = p.pagina.locator('nu-pago-formulario').filter({ visible: true });
      await formulario.getByRole('button', { name: 'Ayuda sobre Monto del cobro' }).click();
      await expect(formulario.getByText(/Captura en USD/).first()).toBeVisible();
      await p.pagina.goto(p.base + '/cobranza/hoy');
      await lista.locator('.movil ion-item').filter({ hasText: ids[0].nombre }).click();
      await modal.getByRole('button', { name: 'Marcar enviado', exact: true }).click();
      await expect(
        lista.getByText('Se registró tu confirmación de envío.', { exact: true }),
      ).toBeVisible();
      await expect(p.pagina.locator('ion-modal.nu-modal-compacto')).toHaveCount(0);
      await lista.locator('ion-segment-button[value="enviados"]').click();
      await expect(
        lista.getByRole('status').filter({ hasText: 'recordatorio en esta página' }),
      ).toHaveText('1 recordatorio en esta página');
      await lista.locator('.movil ion-item').filter({ hasText: ids[0].nombre }).click();
      await expect(
        p.pagina
          .locator('ion-modal.nu-modal-compacto')
          .getByRole('button', { name: 'Enviar por WhatsApp', exact: true }),
      ).toHaveCount(0);
      await enEmpresa(p.cuenta.id, async () => {
        const r = await cliente.query('SELECT estado,version FROM recordatorio_cobro WHERE id=$1', [
          ids[0]?.id,
        ]);
        assert.deepEqual(r.rows, [{ estado: 'enviado', version: 2 }]);
        const n = await cliente.query('SELECT saldo::text FROM nota_venta WHERE id=$1', [
          ids[0]?.nota_id,
        ]);
        assert.equal(n.rows[0].saldo, '100.01');
      });
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'oposición posterior y desconexión impiden usar el enlace guardado en la lista',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
    let aperturas = 0;
    try {
      const ids = await sembrar(p);
      assert.ok(ids[0]);
      await p.pagina.route('https://wa.me/**', async (r) => {
        aperturas++;
        await r.abort();
      });
      await p.pagina.goto(p.base + '/cobranza/hoy');
      const lista = p.pagina.locator('nu-cobros-hoy');
      await lista.locator('.movil ion-item').filter({ hasText: ids[0].nombre }).click();
      await enEmpresa(p.cuenta.id, () =>
        cliente.query('UPDATE cliente SET acepta_contacto=false WHERE id=$1', [ids[0]?.cliente_id]),
      );
      await p.pagina
        .locator('ion-modal.nu-modal-compacto')
        .getByRole('button', { name: 'Enviar por WhatsApp', exact: true })
        .click();
      await expect(
        p.pagina.locator('ion-modal.nu-modal-compacto').getByRole('alert'),
      ).toBeVisible();
      assert.equal(aperturas, 0);
      await p.contexto.setOffline(true);
      await expect(p.pagina.locator('ion-modal.nu-modal-compacto')).toHaveCount(0);
      await expect(
        lista.getByText('Conéctate para consultar los recordatorios y comprobar el contacto.', {
          exact: true,
        }),
      ).toBeVisible();
      await expect(lista.locator('ion-item')).toHaveCount(0);
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'una respuesta de confirmación perdida se comprueba actualizando sin repetir la escritura',
  { timeout: 90000 },
  async () => {
    let cortada = false,
      escrituras = 0;
    const p = await abrirCatalogo(375, 812, 'dark', 'dueno', 'inicio', {
      cortarRespuestaApi: (ruta, codigo) => {
        if (!cortada && ruta.endsWith('/marcar-enviado') && codigo === 200) {
          cortada = true;
          return true;
        }
        return false;
      },
    });
    try {
      const ids = await sembrar(p);
      assert.ok(ids[0]);
      p.pagina.on('request', (r) => {
        if (r.url().endsWith('/marcar-enviado')) escrituras++;
      });
      await p.pagina.goto(p.base + '/cobranza/hoy');
      const lista = p.pagina.locator('nu-cobros-hoy');
      await lista.locator('.movil ion-item').filter({ hasText: ids[0].nombre }).click();
      await p.pagina
        .locator('ion-modal.nu-modal-compacto')
        .getByRole('button', { name: 'Marcar enviado', exact: true })
        .click();
      await expect(
        p.pagina.locator('ion-modal.nu-modal-compacto').getByRole('alert'),
      ).toBeVisible();
      await p.pagina
        .locator('ion-modal.nu-modal-compacto')
        .getByRole('button', { name: 'Sincronizar', exact: true })
        .click();
      await expect(
        lista.getByRole('status').filter({ hasText: 'recordatorios en esta página' }),
      ).toHaveText('0 recordatorios en esta página');
      await lista.locator('ion-segment-button[value="enviados"]').click();
      await expect(
        lista.getByRole('status').filter({ hasText: 'recordatorio en esta página' }),
      ).toHaveText('1 recordatorio en esta página');
      assert.equal(escrituras, 1);
      assert.equal(cortada, true);
      await enEmpresa(p.cuenta.id, async () => {
        const r = await cliente.query('SELECT version,estado FROM recordatorio_cobro WHERE id=$1', [
          ids[0]?.id,
        ]);
        assert.deepEqual(r.rows, [{ version: 2, estado: 'enviado' }]);
      });
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'una preparación tardía no abre WhatsApp después de navegar a otra pantalla',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
    let aperturas = 0,
      preparada = false;
    let liberar = () => {};
    const puerta = new Promise((resolve) => {
      liberar = () => resolve(null);
    });
    try {
      const ids = await sembrar(p);
      assert.ok(ids[0]);
      await p.pagina.route('https://wa.me/**', async (r) => {
        aperturas++;
        await r.abort();
      });
      await p.pagina.route('**/api/v1/recordatorios-cobro/*/whatsapp', async (r) => {
        const respuesta = await r.fetch();
        preparada = true;
        await puerta;
        await r.fulfill({ response: respuesta }).catch(() => {});
      });
      await p.pagina.goto(p.base + '/cobranza/hoy');
      await p.pagina
        .locator('nu-cobros-hoy .movil ion-item')
        .filter({ hasText: ids[0].nombre })
        .click();
      const modal = p.pagina.locator('ion-modal.nu-modal-compacto');
      await modal.getByRole('button', { name: 'Enviar por WhatsApp', exact: true }).click();
      await expect.poll(() => preparada).toBe(true);
      await modal.getByRole('link', { name: 'Ver estado de cuenta', exact: true }).click();
      await expect(
        p.pagina
          .locator('nu-estado-cuenta')
          .getByRole('heading', { name: ids[0].nombre, exact: true }),
      ).toBeVisible();
      liberar();
      await p.pagina.waitForLoadState('networkidle');
      assert.equal(aperturas, 0);
    } finally {
      liberar();
      await p.cerrar();
    }
  },
);
for (const rol of /** @type {const} */ (['contador', 'caja_almacen']))
  test('acciones de atención según permisos de ' + rol, { timeout: 90000 }, async () => {
    const p = await abrirCatalogo(375, 812, 'dark', rol, 'negocio');
    try {
      const ids = await sembrar(p);
      assert.ok(ids[0]);
      await p.pagina.goto(p.base + '/cobranza/hoy');
      await p.pagina
        .locator('nu-cobros-hoy .movil ion-item')
        .filter({ hasText: ids[0].nombre })
        .click();
      const modal = p.pagina.locator('ion-modal.nu-modal-compacto');
      await expect(
        modal.getByRole('button', { name: 'Enviar por WhatsApp', exact: true }),
      ).toHaveCount(rol === 'contador' ? 0 : 1);
      await expect(modal.getByRole('button', { name: 'Marcar enviado', exact: true })).toHaveCount(
        rol === 'contador' ? 0 : 1,
      );
      await revisarPago(p.pagina, 'ion-modal.nu-modal-compacto', 'T-UX.7a4b1/hoy');
      if (rol === 'caja_almacen') {
        await modal.getByRole('button', { name: 'Marcar enviado', exact: true }).click();
        await expect(
          p.pagina
            .locator('nu-cobros-hoy')
            .getByText('Se registró tu confirmación de envío.', { exact: true }),
        ).toBeVisible();
      }
    } finally {
      await p.cerrar();
    }
  });
test('el plan Gratis bloquea la ruta de Cobros de hoy', { timeout: 90000 }, async () => {
  const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'gratis');
  try {
    await p.pagina.goto(p.base + '/cobranza/hoy');
    await expect(p.pagina).toHaveURL(/\/sin-acceso/);
    await expect(p.pagina.locator('nu-cobros-hoy')).toHaveCount(0);
  } finally {
    await p.cerrar();
  }
});
