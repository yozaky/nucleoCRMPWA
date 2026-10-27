import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import {
  authAccesoRespuestaSchema,
  avisoNegocioRespuestaSchema,
} from '../packages/shared/dist/index.js';
import { post } from './auth-fixture.mjs';
import { pedir } from './crm-fixture.mjs';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
import { configuracionAvisoPrueba as configuracion } from './aviso-negocio-fixture.mjs';

/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} p @param {boolean} aviso */
async function preparar(p, aviso = true) {
  const correo = await cliente.query('SELECT correo FROM usuario WHERE id=$1', [
    p.cuenta.usuario_id,
  ]);
  const login = await post(
    'login',
    { correo: correo.rows[0].correo, password: 'Frase sintética segura 42' },
    { 'X-Client': 'native' },
  );
  assert.equal(login.status, 200);
  const token = authAccesoRespuestaSchema.parse(await login.json()).access_token;
  const c = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Cliente sintético de privacidad',$2) RETURNING id",
      [p.cuenta.id, p.cuenta.membresia_id],
    ),
  );
  const id = /** @type {string} */ (c.rows[0].id);
  if (aviso) {
    const r = await pedir('PUT', 'empresa/privacidad/aviso', token, { configuracion });
    assert.equal(r.status, 200);
    const a = avisoNegocioRespuestaSchema.parse(await r.json());
    assert.equal(
      (await pedir('POST', 'empresa/privacidad/aviso/publicar', token, { version: a.version }))
        .status,
      200,
    );
  }
  return { id, token, ruta: '/clientes/' + id + '/privacidad' };
}
/** @param {import('@playwright/test').Page} pagina @param {string} etiqueta @param {string} opcion */
async function seleccionar(pagina, etiqueta, opcion) {
  await pagina.locator(`nu-privacidad-cliente ion-select[label="${etiqueta}"]`).click();
  await pagina.getByRole('radio', { name: opcion, exact: true }).click();
  await expect(pagina.locator('ion-popover')).toBeHidden();
}
/** @param {import('@playwright/test').Page} pagina @param {string} verbo */
async function confirmar(pagina, verbo) {
  const a = pagina.getByRole('alertdialog');
  await expect(a).toBeVisible();
  await a.getByRole('button', { name: verbo, exact: true }).click();
  await expect(a).toBeHidden();
}
/** @param {import('@playwright/test').Page} pagina @param {string} finalidad @param {string} decision */
async function seleccionDecision(
  pagina,
  finalidad = 'Mensajes de seguimiento y cobro',
  decision = 'Otorgó consentimiento',
) {
  await seleccionar(pagina, 'Finalidad', finalidad);
  await seleccionar(pagina, 'Decisión de la persona', decision);
  await seleccionar(pagina, 'Medio de la decisión', 'Verbal');
}

test(
  'ficha, entrega, decisiones, revocación y oposición confirmadas; teclado y seis vistas accesibles',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'gratis');
    try {
      const c = await preparar(p);
      await p.pagina.goto(p.base + '/clientes/' + c.id);
      await expect(p.pagina.locator('nu-cliente-detalle h1')).toHaveText(
        'Cliente sintético de privacidad',
        { timeout: 30000 },
      );
      await p.pagina
        .locator('nu-cliente-detalle nav')
        .getByText('Privacidad del cliente', { exact: true })
        .click();
      const panel = p.pagina.locator('nu-privacidad-cliente');
      await expect(panel.locator('.nombre')).toHaveText('Cliente sintético de privacidad');
      await expect(
        panel.getByRole('button', { name: 'Registrar decisión', exact: true }),
      ).toBeDisabled();
      await seleccionar(p.pagina, 'Medio de entrega', 'Formulario');
      await panel.getByRole('button', { name: 'Registrar entrega', exact: true }).click();
      await confirmar(p.pagina, 'Registrar entrega');
      await expect(panel.getByRole('status')).toHaveText(
        'Entrega registrada. No se modificaron los consentimientos.',
      );
      assert.equal(
        (
          await enEmpresa(p.cuenta.id, () =>
            cliente.query('SELECT id FROM consentimiento WHERE cliente_id=$1', [c.id]),
          )
        ).rowCount,
        0,
      );
      await seleccionDecision(p.pagina);
      await panel.getByRole('button', { name: 'Registrar decisión', exact: true }).focus();
      await panel.getByRole('button', { name: 'Registrar decisión', exact: true }).press('Enter');
      await confirmar(p.pagina, 'Registrar decisión');
      await expect(panel.getByRole('status')).toHaveText(
        'Decisión registrada. Se conservaron las anteriores.',
      );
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
            'nu-privacidad-cliente',
            'T8.4e',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
        }
      await panel
        .getByRole('button', { name: /^Revocar Mensajes/ })
        .filter({ visible: true })
        .click();
      await confirmar(p.pagina, 'Revocar consentimiento');
      await expect(panel.getByRole('status')).toHaveText(
        'Consentimiento revocado. La evidencia se conservó.',
      );
      await expect(panel.locator('.estado-contacto')).toHaveText('No acepta recibir mensajes');
      await seleccionDecision(p.pagina);
      await panel.getByRole('button', { name: 'Registrar decisión', exact: true }).click();
      await confirmar(p.pagina, 'Registrar decisión');
      await expect(panel.locator('.estado-contacto')).toHaveText('Contacto habilitado en la ficha');
      await panel.getByRole('button', { name: 'Retirar contacto', exact: true }).click();
      await confirmar(p.pagina, 'Retirar contacto');
      await expect(panel.locator('.estado-contacto')).toHaveText('No acepta recibir mensajes');
      await p.pagina.reload();
      await expect(panel.locator('.estado-contacto')).toHaveText('No acepta recibir mensajes');
      await panel.getByRole('link', { name: 'Volver al cliente', exact: true }).click();
      await expect(
        p.pagina
          .locator('nu-cliente-detalle')
          .getByText('No acepta recibir mensajes', { exact: true }),
      ).toBeVisible({ timeout: 30000 });
      const h = await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          'SELECT otorgado,revocado_en FROM consentimiento WHERE cliente_id=$1 ORDER BY id',
          [c.id],
        ),
      );
      assert.equal(h.rowCount, 2);
      assert.ok(h.rows[0].otorgado && h.rows[0].revocado_en);
    } finally {
      await p.cerrar();
    }
  },
);

test(
  'conflicto conserva selección; sin red bloquea cambios y consultar recupera la versión',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light');
    try {
      const c = await preparar(p);
      await p.pagina.goto(p.base + c.ruta);
      const panel = p.pagina.locator('nu-privacidad-cliente');
      await seleccionDecision(p.pagina);
      await enEmpresa(p.cuenta.id, () =>
        cliente.query("UPDATE cliente SET nombre='Nombre sintético actualizado' WHERE id=$1", [
          c.id,
        ]),
      );
      await panel.getByRole('button', { name: 'Registrar decisión', exact: true }).click();
      await confirmar(p.pagina, 'Registrar decisión');
      await expect(panel.getByRole('alert')).toContainText('Tu selección se conserva');
      await expect(
        panel.getByRole('button', { name: 'Registrar decisión', exact: true }),
      ).toBeDisabled();
      await panel.getByRole('button', { name: 'Actualizar datos', exact: true }).click();
      await expect(panel.locator('.nombre')).toHaveText('Nombre sintético actualizado');
      await expect(panel.locator('ion-select[label="Finalidad"]')).toHaveJSProperty(
        'value',
        'comunicaciones',
      );
      await p.contexto.setOffline(true);
      await expect(
        panel.getByRole('button', { name: 'Registrar decisión', exact: true }),
      ).toBeDisabled();
      await p.contexto.setOffline(false);
      await panel.getByRole('button', { name: 'Actualizar datos', exact: true }).click();
      await expect(
        panel.getByRole('button', { name: 'Registrar decisión', exact: true }),
      ).toBeEnabled();
      await panel.getByRole('link', { name: 'Volver al cliente', exact: true }).click();
      await confirmar(p.pagina, 'Volver');
      await expect(p.pagina).toHaveURL(p.base + c.ruta);
      await panel.getByRole('button', { name: 'Registrar decisión', exact: true }).click();
      await confirmar(p.pagina, 'Registrar decisión');
      await expect(panel.getByRole('status')).toHaveText(
        'Decisión registrada. Se conservaron las anteriores.',
      );
    } finally {
      await p.cerrar();
    }
  },
);

test(
  'respuesta perdida exige consultar antes de repetir y no duplica la decisión',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'dark');
    try {
      const c = await preparar(p);
      await p.pagina.goto(p.base + c.ruta);
      const panel = p.pagina.locator('nu-privacidad-cliente');
      await seleccionDecision(p.pagina, 'Promociones', 'No otorgó consentimiento');
      await p.contexto.route('**/api/v1/clientes/*/privacidad/consentimientos', async (ruta) => {
        const r = await ruta.fetch();
        assert.equal(r.status(), 200);
        await ruta.abort('failed');
      });
      await panel.getByRole('button', { name: 'Registrar decisión', exact: true }).click();
      await confirmar(p.pagina, 'Registrar decisión');
      await expect(panel.getByRole('alert')).toContainText('No se pudo confirmar el cambio');
      await expect(
        panel.getByRole('button', { name: 'Registrar decisión', exact: true }),
      ).toBeDisabled();
      await p.contexto.unroute('**/api/v1/clientes/*/privacidad/consentimientos');
      await panel.getByRole('button', { name: 'Actualizar datos', exact: true }).click();
      await expect(panel.locator('ion-list').first()).toContainText('No otorgó consentimiento');
      assert.equal(
        (
          await enEmpresa(p.cuenta.id, () =>
            cliente.query('SELECT id FROM consentimiento WHERE cliente_id=$1', [c.id]),
          )
        ).rowCount,
        1,
      );
    } finally {
      await p.cerrar();
    }
  },
);

test(
  'sin aviso permite retirar contacto; lectura vencida y retiro por 403',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'dark');
    try {
      const c = await preparar(p, false);
      await p.pagina.goto(p.base + c.ruta);
      const panel = p.pagina.locator('nu-privacidad-cliente');
      await expect(
        panel.getByRole('link', { name: 'Preparar aviso del negocio', exact: true }),
      ).toBeVisible();
      await expect(panel.locator('ion-select[label="Medio de entrega"]')).toHaveJSProperty(
        'disabled',
        true,
      );
      await panel.getByRole('button', { name: 'Retirar contacto', exact: true }).click();
      await confirmar(p.pagina, 'Retirar contacto');
      await expect(panel.locator('.estado-contacto')).toHaveText('No acepta recibir mensajes');
      await enEmpresa(p.cuenta.id, () =>
        cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
      );
      await p.pagina.reload();
      await expect(panel.locator('.nombre')).toHaveText('Cliente sintético de privacidad');
      await expect(panel).toContainText('Tu acceso actual no permite registrar cambios');
      await p.contexto.route('**/api/v1/clientes/*/privacidad?*', (r) =>
        r.fulfill({
          status: 403,
          contentType: 'application/problem+json',
          body: JSON.stringify({
            type: 'about:blank',
            status: 403,
            code: 'SIN_PERMISO',
            title: 'Acceso no permitido',
            detail: 'El acceso a la privacidad cambió.',
          }),
        }),
      );
      await panel.getByRole('button', { name: 'Actualizar datos', exact: true }).click();
      await expect(panel.getByRole('alert')).toContainText('El acceso a la privacidad cambió');
      await expect(panel.locator('.nombre')).toHaveCount(0);
      await expect(panel.locator('ion-select')).toHaveCount(0);
    } finally {
      await p.cerrar();
    }
  },
);

test('otros roles no ven la entrada ni abren la vista privada', { timeout: 180000 }, async () => {
  for (const rol of /** @type {const} */ (['vendedor', 'caja_almacen', 'contador'])) {
    const p = await abrirCatalogo(1280, 800, 'light', rol, 'negocio');
    try {
      const c = await preparar(p, false);
      await p.pagina.goto(p.base + '/clientes/' + c.id);
      await expect(p.pagina.locator('nu-cliente-detalle h1')).toHaveText(
        'Cliente sintético de privacidad',
        { timeout: 30000 },
      );
      await expect(
        p.pagina.locator('nu-cliente-detalle').getByText('Privacidad del cliente', { exact: true }),
      ).toHaveCount(0);
      await p.pagina.goto(p.base + c.ruta);
      await expect(p.pagina.locator('nu-privacidad-cliente')).toHaveCount(0);
    } finally {
      await p.cerrar();
    }
  }
});

test(
  'historial paginado y cliente bloqueado conservan consulta y revocación',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(1280, 800, 'light');
    try {
      const c = await preparar(p);
      const f = await (await pedir('GET', `clientes/${c.id}/privacidad`, c.token)).json();
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "INSERT INTO consentimiento(empresa_id,cliente_id,finalidad,otorgado,aviso_version_id,medio) SELECT $1,$2,'principal',true,$3,'formulario' FROM generate_series(1,51)",
          [p.cuenta.id, c.id, f.aviso_vigente.id],
        ),
      );
      await p.pagina.goto(p.base + c.ruta);
      const panel = p.pagina.locator('nu-privacidad-cliente');
      await expect(panel.locator('tbody tr')).toHaveCount(50);
      await panel.getByRole('button', { name: 'Más antiguas', exact: true }).click();
      await expect(panel.locator('tbody tr')).toHaveCount(1);
      await expect(panel.getByRole('button', { name: 'Más antiguas', exact: true })).toBeDisabled();
      await panel.getByRole('button', { name: 'Anteriores', exact: true }).click();
      await expect(panel.locator('tbody tr')).toHaveCount(50);
      await enEmpresa(p.cuenta.id, () =>
        cliente.query('UPDATE cliente SET bloqueado_en=now() WHERE id=$1', [c.id]),
      );
      await panel.getByRole('button', { name: 'Actualizar datos', exact: true }).click();
      await expect(panel).toContainText('Cliente bloqueado o anonimizado');
      await expect(panel.locator('ion-select[label="Finalidad"]')).toHaveJSProperty(
        'disabled',
        true,
      );
      await panel
        .getByRole('button', { name: /^Revocar Operación/ })
        .filter({ visible: true })
        .first()
        .click();
      await confirmar(p.pagina, 'Revocar consentimiento');
      await expect(panel.getByRole('status')).toHaveText(
        'Consentimiento revocado. La evidencia se conservó.',
      );
    } finally {
      await p.cerrar();
    }
  },
);

function diferido() {
  let resolver = () => {};
  const promesa = new Promise((r) => (resolver = () => r(undefined)));
  return { promesa, resolver: () => resolver() };
}
test(
  'una respuesta tardía de otro cliente no aparece al cambiar la ficha',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light'),
      recibida = diferido(),
      liberar = diferido(),
      terminada = diferido();
    try {
      const c = await preparar(p),
        otro = await enEmpresa(p.cuenta.id, () =>
          cliente.query(
            "INSERT INTO cliente(empresa_id,tipo,nombre) VALUES($1,'persona','Segunda persona sintética') RETURNING id",
            [p.cuenta.id],
          ),
        );
      const segundo = /** @type {string} */ (otro.rows[0].id);
      let retenida = false;
      await p.contexto.route('**/api/v1/clientes/*/privacidad?*', async (ruta) => {
        if (new URL(ruta.request().url()).pathname.includes(c.id) && !retenida) {
          retenida = true;
          const r = await ruta.fetch();
          recibida.resolver();
          await liberar.promesa;
          try {
            await ruta.fulfill({ response: r });
          } finally {
            terminada.resolver();
          }
        } else await ruta.continue();
      });
      await p.pagina.goto(p.base + c.ruta);
      await recibida.promesa;
      await p.pagina.evaluate((id) => {
        globalThis.history.pushState({}, '', '/clientes/' + id + '/privacidad');
        globalThis.dispatchEvent(new globalThis.PopStateEvent('popstate'));
      }, segundo);
      const panel = p.pagina.locator('nu-privacidad-cliente');
      await expect(panel.locator('.nombre')).toHaveText('Segunda persona sintética');
      liberar.resolver();
      await terminada.promesa;
      await expect(panel.locator('.nombre')).toHaveText('Segunda persona sintética');
      await expect(panel).not.toContainText('Cliente sintético de privacidad');
    } finally {
      liberar.resolver();
      await p.cerrar();
    }
  },
);
