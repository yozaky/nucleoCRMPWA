import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
import { configuracionAvisoPrueba as c } from './aviso-negocio-fixture.mjs';
test(
  'solo lectura conserva consulta y un rechazo retira el contenido anterior',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'dark', 'dueno', 'gratis');
    try {
      await p.pagina.goto(p.base + '/ajustes/aviso-negocio');
      const panel = await llenar(p.pagina);
      await panel.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      await expect(panel.getByRole('status')).toContainText('Borrador guardado');
      await enEmpresa(p.cuenta.id, () =>
        cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
      );
      await p.pagina.reload();
      await expect(
        panel.getByRole('textbox', {
          name: 'Nombre de la persona o negocio responsable',
          exact: true,
        }),
      ).toHaveValue(c.responsable);
      await expect(
        panel.getByRole('textbox', { name: 'Domicilio del responsable', exact: true }),
      ).toBeDisabled();
      await expect(
        panel.getByRole('button', { name: 'Guardar borrador', exact: true }),
      ).toBeDisabled();
      await p.contexto.route('**/api/v1/empresa/privacidad/aviso', (r) =>
        r.fulfill({
          status: 403,
          contentType: 'application/problem+json',
          body: JSON.stringify({
            type: 'about:blank',
            status: 403,
            code: 'SIN_PERMISO',
            title: 'Acceso no permitido',
            detail: 'El acceso al aviso cambió.',
          }),
        }),
      );
      await panel.getByRole('button', { name: 'Consultar aviso', exact: true }).click();
      await expect(panel.getByRole('alert')).toContainText('El acceso al aviso cambió');
      await expect(
        panel.getByRole('textbox', {
          name: 'Nombre de la persona o negocio responsable',
          exact: true,
        }),
      ).toHaveCount(0);
      await p.contexto.unroute('**/api/v1/empresa/privacidad/aviso');
      await panel.getByRole('button', { name: 'Consultar aviso', exact: true }).click();
      await expect(
        panel.getByRole('textbox', {
          name: 'Nombre de la persona o negocio responsable',
          exact: true,
        }),
      ).toHaveValue(c.responsable);
    } finally {
      await p.cerrar();
    }
  },
);
const ruta = '/ajustes/aviso-negocio';
/** @param {import('@playwright/test').Page} pagina */
async function llenar(pagina) {
  const panel = pagina.locator('nu-aviso-negocio');
  const campos = [
    ['Nombre de la persona o negocio responsable', c.responsable],
    ['Domicilio del responsable', c.domicilio],
    ['Persona o área que atiende datos personales', c.area_arco],
    ['Correo para solicitudes de datos personales', c.correo_arco],
    ['Finalidades principales', c.finalidades_principales.join('\n')],
    ['Cómo limitar el uso de datos o revocar el consentimiento', c.medios_limitar_uso],
    ['Dónde se comunicarán los cambios al aviso', c.medio_cambios],
  ];
  for (const [nombre, valor] of campos) {
    assert.ok(nombre && valor);
    await panel.getByRole('textbox', { name: nombre, exact: true }).fill(valor);
  }
  for (const nombre of ['Contacto', 'Ventas, pagos y saldos']) {
    await panel.getByRole('checkbox', { name: nombre, exact: true }).click();
    await expect(panel.getByRole('checkbox', { name: nombre, exact: true })).toBeChecked();
  }
  return panel;
}
/** @param {import('@playwright/test').Page} pagina @param {string} nombre */
async function confirmar(pagina, nombre) {
  const alerta = pagina.getByRole('alertdialog');
  await expect(alerta).toBeVisible();
  await alerta.getByRole('button', { name: nombre, exact: true }).click();
  await expect(alerta).toBeHidden();
}
test(
  'dueño prepara, guarda, copia, publica y retira un aviso; recarga y seis vistas accesibles',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'gratis');
    try {
      await p.contexto.addInitScript(
        "Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async texto=>{globalThis.__avisoCopiado=texto;}}});",
      );
      await p.pagina.goto(p.base + '/ajustes');
      await p.pagina.getByRole('link', { name: 'Aviso del negocio', exact: true }).click();
      const panel = p.pagina.locator('nu-aviso-negocio');
      await expect(
        panel.getByRole('button', { name: 'Guardar borrador', exact: true }),
      ).toBeVisible();
      await panel.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      await expect(panel.getByRole('alert')).toContainText('Revisa los campos');
      await llenar(p.pagina);
      await p.pagina.setViewportSize({ width: 1280, height: 800 });
      await panel.getByRole('button', { name: 'Guardar borrador', exact: true }).focus();
      await panel.getByRole('button', { name: 'Guardar borrador', exact: true }).press('Enter');
      await expect(panel.getByRole('status')).toHaveText(
        'Borrador guardado. La publicación no cambió.',
      );
      await panel.getByRole('button', { name: 'Copiar aviso simplificado', exact: true }).click();
      await expect(panel.getByRole('status')).toHaveText('Texto del borrador copiado.');
      assert.ok(
        String(await p.pagina.evaluate('globalThis.__avisoCopiado')).includes(
          'BORRADOR: requiere revisión de un abogado',
        ),
      );
      await panel.getByRole('button', { name: 'Publicar aviso', exact: true }).click();
      await confirmar(p.pagina, 'Publicar aviso');
      await expect(panel.getByRole('status')).toHaveText('Aviso publicado como borrador.');
      await p.pagina.reload();
      await expect(
        panel.getByRole('textbox', {
          name: 'Nombre de la persona o negocio responsable',
          exact: true,
        }),
      ).toHaveValue(c.responsable);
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
            'nu-aviso-negocio',
            'T8.4c1',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
        }
      await panel.getByRole('button', { name: 'Retirar aviso público', exact: true }).click();
      await confirmar(p.pagina, 'Retirar aviso público');
      await expect(panel.getByRole('status')).toHaveText('Aviso público retirado.');
      const fila = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT publicacion FROM aviso_negocio WHERE empresa_id=$1', [p.cuenta.id]),
      );
      assert.equal(fila.rows[0].publicacion, null);
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'conflicto conserva la propuesta y consultar exige confirmar su descarte',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'gratis');
    try {
      await p.pagina.goto(p.base + ruta);
      const panel = await llenar(p.pagina);
      await panel.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      await expect(panel.getByRole('status')).toContainText('Borrador guardado');
      await panel
        .getByRole('textbox', { name: 'Nombre de la persona o negocio responsable', exact: true })
        .fill('Propuesta local sin perder');
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "UPDATE aviso_negocio SET configuracion=jsonb_set(configuracion,'{responsable}',to_jsonb('Nombre confirmado en otro dispositivo'::text)) WHERE empresa_id=$1",
          [p.cuenta.id],
        ),
      );
      await panel.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      await expect(panel.getByRole('alert')).toContainText('El aviso cambió');
      await expect(
        panel.getByRole('textbox', {
          name: 'Nombre de la persona o negocio responsable',
          exact: true,
        }),
      ).toHaveValue('Propuesta local sin perder');
      await expect(
        panel.getByRole('button', { name: 'Guardar borrador', exact: true }),
      ).toBeDisabled();
      await panel.getByRole('button', { name: 'Consultar aviso', exact: true }).click();
      await confirmar(p.pagina, 'Volver');
      await expect(
        panel.getByRole('textbox', {
          name: 'Nombre de la persona o negocio responsable',
          exact: true,
        }),
      ).toHaveValue('Propuesta local sin perder');
      await panel.getByRole('button', { name: 'Consultar aviso', exact: true }).click();
      await confirmar(p.pagina, 'Descartar cambios');
      await expect(
        panel.getByRole('textbox', {
          name: 'Nombre de la persona o negocio responsable',
          exact: true,
        }),
      ).toHaveValue('Nombre confirmado en otro dispositivo');
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'desconexión conserva captura en memoria y una respuesta perdida se recupera por consulta',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'dark', 'dueno', 'gratis');
    try {
      await p.pagina.goto(p.base + ruta);
      const panel = await llenar(p.pagina);
      await p.contexto.setOffline(true);
      await expect(
        panel.getByRole('button', { name: 'Guardar borrador', exact: true }),
      ).toBeDisabled();
      await expect(
        panel.getByRole('textbox', { name: 'Domicilio del responsable', exact: true }),
      ).toHaveValue(c.domicilio);
      await p.contexto.setOffline(false);
      await expect(
        panel.getByRole('button', { name: 'Guardar borrador', exact: true }),
      ).toBeEnabled();
      let cortado = false;
      await p.contexto.route('**/api/v1/empresa/privacidad/aviso', async (r) => {
        if (r.request().method() === 'PUT' && !cortado) {
          cortado = true;
          const respuesta = await r.fetch();
          assert.equal(respuesta.status(), 200);
          await r.abort('failed');
        } else await r.continue();
      });
      await panel.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      await expect(panel.getByRole('alert')).toContainText('No se pudo confirmar');
      await expect(
        panel.getByRole('textbox', { name: 'Domicilio del responsable', exact: true }),
      ).toHaveValue(c.domicilio);
      await panel.getByRole('button', { name: 'Consultar aviso', exact: true }).click();
      await confirmar(p.pagina, 'Descartar cambios');
      await expect(
        panel.getByRole('button', { name: 'Publicar aviso', exact: true }),
      ).toBeEnabled();
      const r = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT id,version,publicacion FROM aviso_negocio WHERE empresa_id=$1', [
          p.cuenta.id,
        ]),
      );
      assert.equal(r.rowCount, 1);
      assert.equal(r.rows[0].version, 1);
      assert.equal(r.rows[0].publicacion, null);
      assert.equal(cortado, true);
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'vendedor, Caja y Contador no ven ni abren la administración del aviso',
  { timeout: 180000 },
  async () => {
    for (const rol of /** @type {const} */ (['vendedor', 'caja_almacen', 'contador'])) {
      const p = await abrirCatalogo(375, 812, 'light', rol, 'negocio');
      try {
        await p.pagina.goto(p.base + '/ajustes');
        await expect(p.pagina.getByRole('heading', { name: 'Ajustes', exact: true })).toBeVisible();
        await expect(
          p.pagina.getByRole('link', { name: 'Aviso del negocio', exact: true }),
        ).toHaveCount(0);
        await p.pagina.goto(p.base + ruta);
        await expect(p.pagina).toHaveURL(/\/sin-acceso(?:\?|$)/);
        await expect(p.pagina.locator('nu-aviso-negocio')).toHaveCount(0);
      } finally {
        await p.cerrar();
      }
    }
  },
);
