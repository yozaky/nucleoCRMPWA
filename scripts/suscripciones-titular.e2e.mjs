import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { correos, cuentaVerificada, empresaDelCorreo, entrada } from './auth-fixture.mjs';
import './stripe-prueba.mjs';
import { abrirCatalogo, cliente, enEmpresa } from './ui-catalogo-prueba.mjs';
import { revisar } from './ui-cotizaciones-prueba.mjs';

test(
  'el dueño propone un titular y el receptor acepta con un código en Plan y uso',
  { timeout: 120_000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light');
    try {
      const datos = await cuentaVerificada();
      const cuenta = await empresaDelCorreo(datos.correo);
      assert.ok(cuenta);
      const nombre = 'Elena de Prueba';
      const id = await enEmpresa(p.cuenta.id, async () => {
        await cliente.query('UPDATE usuario SET nombre=$2 WHERE id=$1', [
          cuenta.usuario_id,
          nombre,
        ]);
        const r = await cliente.query(
          `INSERT INTO membresia(empresa_id,usuario_id,rol_id)
          VALUES($1,$2,(SELECT id FROM rol WHERE empresa_id IS NULL AND clave='dueno')) RETURNING id`,
          [p.cuenta.id, cuenta.usuario_id],
        );
        return r.rows[0].id;
      });
      const plan = p.base + '/ajustes/plan';
      const selector = 'nu-titular-facturacion';
      await p.pagina.goto(plan);
      const titular = p.pagina.locator(selector).filter({ visible: true });
      await expect(
        titular.getByText('El negocio necesita designar un titular', { exact: false }),
      ).toBeVisible();
      await titular.locator('ion-select[label="Elegir titular"]').click();
      await p.pagina.getByRole('radio', { name: nombre, exact: true }).click();
      await titular.getByRole('button', { name: 'Proponer titular' }).click();
      await titular.getByLabel('Contraseña actual', { exact: true }).fill(entrada().password);
      await titular.getByRole('button', { name: 'Confirmar propuesta' }).click();
      await expect(
        titular.getByText(`En espera de que ${nombre} acepte.`, { exact: false }),
      ).toBeVisible();

      const navegador = p.contexto.browser();
      assert.ok(navegador);
      const contexto = await navegador.newContext({
        viewport: { width: 375, height: 812 },
        reducedMotion: 'reduce',
        serviceWorkers: 'block',
      });
      await contexto.addInitScript(() => {
        if (globalThis.location.origin !== 'null')
          globalThis.localStorage.setItem('nu_guia_completada', '1');
      });
      const auth = p.base + '/api/v1/auth';
      const headers = { Origin: p.base };
      const login = await contexto.request.post(auth + '/login', {
        headers,
        data: { correo: datos.correo, password: datos.password },
      });
      assert.equal(login.status(), 200);
      const acceso = await contexto.request.post(auth + '/cambiar-empresa', {
        headers,
        data: { membresia_id: id },
      });
      assert.equal(acceso.status(), 200, await acceso.text());
      await cliente.query('UPDATE usuario SET google_id=$2, password_hash=NULL WHERE id=$1', [
        cuenta.usuario_id,
        'google-sintetico-' + cuenta.usuario_id,
      ]);

      const pagina = await contexto.newPage();
      await pagina.goto(plan);
      const receptor = pagina.locator(selector).filter({ visible: true });
      await receptor.getByRole('button', { name: 'Aceptar titularidad', exact: true }).click();
      await receptor.getByRole('button', { name: 'Enviar código', exact: true }).click();
      const campo = receptor.getByLabel('Código de confirmación', { exact: true });
      await expect(campo).toBeVisible();
      const correo = correos.at(-1);
      assert.equal(correo?.destinatario, datos.correo);
      const codigo = correo?.texto.match(/^Código: (\d{10})$/m)?.[1];
      assert.ok(codigo);
      await expect(receptor.getByRole('button', { name: 'Confirmar aceptación' })).toBeDisabled();
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await pagina.setViewportSize({ width, height });
          await pagina.emulateMedia({ colorScheme: tema });
          await expect(pagina.locator('ion-toast')).toHaveCount(0, { timeout: 8_000 });
          await revisar(
            pagina,
            selector,
            (tema === 'light' ? 'claro' : 'oscuro') + `-${width}x${height}`,
            'T-SUS.6g3',
          );
        }

      await campo.fill(codigo);
      await receptor.getByRole('button', { name: 'Confirmar aceptación' }).click();
      await expect(receptor.getByText(nombre + ' (tú)', { exact: true })).toBeVisible();
      await expect(pagina.getByRole('button', { name: 'Probar pago de Inicio' })).toBeVisible();
      await pagina.getByRole('button', { name: 'Probar pago de Inicio' }).click();
      await expect(
        pagina.locator('nu-pago-suscripcion').getByRole('button', { name: 'Enviar código' }),
      ).toBeVisible();
      await p.pagina.reload();
      await expect(titular.getByText(nombre, { exact: true })).toBeVisible();
      await expect(p.pagina.getByRole('button', { name: 'Probar pago de Inicio' })).toHaveCount(0);
    } finally {
      await p.cerrar();
    }
  },
);
