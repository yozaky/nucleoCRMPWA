import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { expect } from '@playwright/test';
import {
  app,
  ConfigService,
  cuentaVerificada,
  empresaDelCorreo,
  origen,
  post,
} from './auth-fixture.mjs';
import { abrirCatalogo, cliente, enEmpresa, revisarCatalogo } from './ui-catalogo-prueba.mjs';
import { revisarPago as revisarVista } from './ui-pagos-prueba.mjs';

test(
  'Plan muestra uso real, seis capturas accesibles y cambios de vigencia',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light');
    try {
      await p.pagina.goto(p.base + '/inicio');
      await p.pagina.locator('#inicio-plan').click();
      const vista = p.pagina.locator('nu-plan').filter({ visible: true });
      await expect(vista.getByRole('heading', { name: 'Gratis', exact: true })).toBeVisible();
      await expect(
        vista.getByRole('heading', { name: 'Cambio de plan', exact: true }),
      ).toBeVisible();
      await expect(
        vista.getByText('Solicita el cambio a la administración de Núcleo.'),
      ).toBeVisible();
      await expect(vista.locator('.limites li').first()).toContainText('1 de 1');
      await expect(vista.getByText('Límite alcanzado.', { exact: true })).toBeVisible();
      await expect(vista.getByText('No incluido', { exact: true })).toHaveCount(2);
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarVista(
            p.pagina,
            'nu-plan',
            process.argv.includes('--capturas-estilo') ? 'T-UX.2c1/plan' : 'T-UX.10',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
        }
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='crece'),estado='vencida' WHERE empresa_id=$1",
          [p.cuenta.id],
        ),
      );
      await vista.getByRole('button', { name: 'Sincronizar', exact: true }).click();
      await expect(vista.getByRole('heading', { name: 'Crece', exact: true })).toBeVisible();
      await expect(vista.getByText('Solo consulta.', { exact: true })).toBeVisible();
      await expect(vista.locator('.cifra').filter({ hasText: 'ilimitados' })).toHaveCount(2);
      await expect(vista.getByText('Invitar contador', { exact: true })).toBeVisible();
    } finally {
      await p.cerrar();
    }
  },
);

test(
  'El Dueño conserva el historial y descarga sus datos al regresar a Gratis',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio');
    try {
      await enEmpresa(p.cuenta.id, async () => {
        const quien = await cliente.query(
          `INSERT INTO cliente(empresa_id,tipo,nombre)
           SELECT $1,'persona','Cliente de historial ' || n FROM generate_series(1,21) n
           RETURNING id`,
          [p.cuenta.id],
        );
        const clienteId = quien.rows[0]?.id;
        assert.ok(clienteId);
        await cliente.query(
          `INSERT INTO cotizacion(empresa_id,cliente_id,folio,fecha_emision)
           SELECT $1,$2,'COT-' || lpad(n::text,6,'0'),'2026-11-16' FROM generate_series(31,33) n`,
          [p.cuenta.id, clienteId],
        );
        await cliente.query(
          `UPDATE suscripcion SET estado='en_gracia',inicio_en=now()-interval '45 days',
           periodo_actual_fin=now()-interval '8 days',gracia_hasta=now()-interval '1 day'
           WHERE empresa_id=$1`,
          [p.cuenta.id],
        );
      });
      await p.pagina.goto(p.base + '/ajustes/plan');
      const vista = p.pagina.locator('nu-plan').filter({ visible: true });
      await expect(vista.getByRole('heading', { name: 'Gratis', exact: true })).toBeVisible();
      await expect(
        vista.getByText('Terminó tu suscripción de pago.', { exact: false }),
      ).toBeVisible();
      const historial = vista.locator('nu-historial-negocio');
      await expect(historial.getByRole('heading', { name: 'Historial del negocio' })).toBeVisible();
      await expect(historial.locator('ion-item')).toHaveCount(20);
      await historial.getByRole('button', { name: 'Ver más registros' }).click();
      await expect(historial.locator('ion-item')).toHaveCount(21);
      await historial.locator('ion-select[label="Tipo de registro"]').click();
      await p.pagina.getByRole('radio', { name: 'Cotizaciones', exact: true }).click();
      await expect(historial.getByText('COT-000032', { exact: true })).toBeVisible();
      await expect(historial.locator('ion-item')).toHaveCount(3);
      await p.pagina.waitForLoadState('networkidle');
      await expect(p.pagina.locator('ion-toast')).toHaveCount(0);

      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarCatalogo(
            p.pagina,
            'nu-historial-negocio',
            'T-SUS.1b',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
        }

      const descarga = p.pagina.waitForEvent('download');
      await historial.getByRole('button', { name: 'Descargar datos' }).press('Enter');
      const archivo = await descarga;
      assert.equal(archivo.suggestedFilename(), 'datos-del-negocio.json');
      const ubicacion = await archivo.path();
      assert.ok(ubicacion);
      const contenido = JSON.parse(await readFile(ubicacion, 'utf8'));
      assert.equal(contenido.empresa_id, p.cuenta.id);
      assert.equal(contenido.datos.clientes.length, 21);
      assert.ok(
        contenido.datos.cotizaciones.some(
          (/** @type {{ folio: string }} */ fila) => fila.folio === 'COT-000032',
        ),
      );
      await expect(historial.getByRole('status')).toContainText('La copia está lista');
    } finally {
      await p.cerrar();
    }
  },
);

test(
  'El Dueño recorre la vigencia manual, recupera su equipo y consulta el historial en ambas bajas',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(1280, 800, 'light');
    const autorizados = process.env['OPERADORES_PLANES_IDS'];
    try {
      const operador = await cuentaVerificada();
      const cuentaOperador = await empresaDelCorreo(operador.correo);
      assert.ok(cuentaOperador);
      app.get(ConfigService).set('OPERADORES_PLANES_IDS', [cuentaOperador.usuario_id]);
      const inicio = await post(
        'login',
        { correo: operador.correo, password: operador.password },
        { 'X-Client': 'native' },
      );
      assert.equal(inicio.status, 200);
      const { access_token: token } = await inicio.json();
      const asignar = async (
        /** @type {'gratis'|'negocio'} */ plan,
        /** @type {{periodo_actual_fin?: string; gracia_hasta?: string}} */ cobertura = {},
      ) => {
        const respuesta = await fetch(`${origen.replace(/\/auth$/, '')}/admin/cambiar-plan`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            empresa_id: p.cuenta.id,
            plan_clave: plan,
            motivo: 'Prueba del recorrido de suscripción',
            ...cobertura,
          }),
        });
        const resultado = await respuesta.json();
        assert.equal(respuesta.status, 200, JSON.stringify(resultado));
        return resultado.suscripcion_id;
      };

      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "UPDATE suscripcion SET inicio_en=now()-interval '2 days' WHERE empresa_id=$1",
          [p.cuenta.id],
        ),
      );
      const periodoId = await asignar('negocio', {
        periodo_actual_fin: new Date(Date.now() + 86_400_000).toISOString(),
        gracia_hasta: new Date(Date.now() + 172_800_000).toISOString(),
      });
      assert.ok(periodoId);
      const persona = await cuentaVerificada();
      const integrante = await empresaDelCorreo(persona.correo);
      assert.ok(integrante);
      const membresia = await enEmpresa(p.cuenta.id, async () => {
        await cliente.query("UPDATE usuario SET nombre='Vendedor de prueba' WHERE id=$1", [
          integrante.usuario_id,
        ]);
        const equipo = await cliente.query(
          `INSERT INTO membresia(empresa_id,usuario_id,rol_id)
         SELECT $1,$2,id FROM rol WHERE empresa_id IS NULL AND clave='vendedor'
         RETURNING id`,
          [p.cuenta.id, integrante.usuario_id],
        );
        const registro = await cliente.query(
          "INSERT INTO cliente(empresa_id,tipo,nombre) VALUES($1,'persona','Cliente de prueba') RETURNING id",
          [p.cuenta.id],
        );
        await cliente.query(
          "INSERT INTO cotizacion(empresa_id,cliente_id,folio,fecha_emision) VALUES($1,$2,'COT-000004','2026-11-16')",
          [p.cuenta.id, registro.rows[0]?.id],
        );
        return equipo.rows[0]?.id;
      });
      assert.ok(membresia);

      await p.pagina.goto(p.base + '/ajustes/plan');
      const plan = p.pagina.locator('nu-plan').filter({ visible: true });
      await expect(plan.getByRole('heading', { name: 'Negocio', exact: true })).toBeVisible();
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          `UPDATE suscripcion SET inicio_en=now()-interval '4 minutes',
         periodo_actual_fin=now()-interval '2 minutes' WHERE id=$1`,
          [periodoId],
        ),
      );
      const sincronizar = plan.getByRole('button', { name: 'Sincronizar', exact: true });
      await sincronizar.click();
      await expect(
        plan.getByText('Tu suscripción está en periodo de gracia.', { exact: false }),
      ).toBeVisible();
      await enEmpresa(p.cuenta.id, () =>
        cliente.query("UPDATE suscripcion SET gracia_hasta=now()-interval '1 minute' WHERE id=$1", [
          periodoId,
        ]),
      );
      await sincronizar.click();
      await expect(plan.getByRole('heading', { name: 'Gratis', exact: true })).toBeVisible();
      await expect(plan.locator('.limites li').first()).toContainText('1 de 1');
      const historial = plan.locator('nu-historial-negocio');
      await expect(historial.getByText('Cliente de prueba', { exact: true })).toBeVisible();
      const descarga = p.pagina.waitForEvent('download');
      await historial.getByRole('button', { name: 'Descargar datos' }).click();
      const archivo = await (await descarga).path();
      assert.ok(archivo);
      const contenido = JSON.parse(await readFile(archivo, 'utf8'));
      assert.equal(contenido.empresa_id, p.cuenta.id);
      assert.equal(contenido.datos.cotizaciones[0].folio, 'COT-000004');

      await plan.getByRole('link', { name: 'Volver a Ajustes' }).click();
      await p.pagina.getByRole('link', { name: 'Equipo e invitaciones', exact: true }).click();
      const equipo = p.pagina.locator('nu-equipo').filter({ visible: true });
      const fila = equipo.getByRole('row', { name: /Vendedor de prueba/ });
      await expect(fila.getByText('Suspendida', { exact: true })).toBeVisible();
      await asignar('negocio', {
        periodo_actual_fin: new Date(Date.now() + 259_200_000).toISOString(),
      });
      await expect(fila.getByText('Suspendida', { exact: true })).toBeVisible();
      await fila.locator(`#equipo-editar-${membresia}`).click();
      await equipo.locator('ion-select[name="estado"]').click();
      await p.pagina.getByRole('radio', { name: 'Activa', exact: true }).click();
      await equipo.getByRole('button', { name: 'Guardar acceso' }).click();
      await p.pagina
        .locator('ion-alert')
        .getByRole('button', { name: 'Cambiar acceso', exact: true })
        .click();
      await expect(equipo.getByText('Acceso actualizado.', { exact: true })).toBeVisible();
      await expect(fila.getByText('Activa', { exact: true })).toBeVisible();

      await asignar('gratis');
      await p.pagina.goto(p.base + '/ajustes/plan');
      const abrir = plan.getByRole('button', { name: 'Consultar historial y exportar' });
      await expect(abrir).toBeVisible();
      await expect(abrir).toHaveAttribute('aria-expanded', 'false');
      await expect(historial).toHaveCount(0);
      await abrir.press('Enter');
      const cerrar = plan.getByRole('button', { name: 'Ocultar historial' });
      await expect(cerrar).toHaveAttribute('aria-expanded', 'true');
      await expect(historial.getByText('Cliente de prueba', { exact: true })).toBeVisible();
      await historial.locator('ion-select[label="Tipo de registro"]').click();
      await p.pagina.getByRole('radio', { name: 'Cotizaciones', exact: true }).click();
      await expect(historial.getByText('COT-000004', { exact: true })).toBeVisible();
      await p.pagina.waitForLoadState('networkidle');
      await expect(p.pagina.locator('ion-toast')).toHaveCount(0);
      const capturas = new URL('../docs/capturas/T-SUS.3c/', import.meta.url);
      const capturar = process.argv.includes('--capturas');
      if (capturar) await mkdir(capturas, { recursive: true });
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarVista(p.pagina, 'nu-plan', 'T-SUS.3c');
          if (capturar) {
            await cerrar.evaluate((boton) => boton.scrollIntoView({ block: 'center' }));
            const nombre = `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}.png`;
            await p.pagina.screenshot({
              path: fileURLToPath(new URL(nombre, capturas)),
              animations: 'disabled',
            });
          }
        }
      await cerrar.click();
      await expect(historial).toHaveCount(0);
    } finally {
      if (autorizados === undefined) delete process.env['OPERADORES_PLANES_IDS'];
      else process.env['OPERADORES_PLANES_IDS'] = autorizados;
      await p.cerrar();
    }
  },
);

test(
  'Plan permite reintentar y retira los datos al perder la conexión',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(768, 1024, 'dark');
    try {
      await p.pagina.goto(p.base + '/ajustes/plan');
      const vista = p.pagina.locator('nu-plan').filter({ visible: true });
      await expect(vista.locator('.nombre-plan')).toHaveText('Gratis');
      await p.pagina.route('**/api/v1/empresa/suscripcion', (ruta) =>
        ruta.fulfill({ status: 500, contentType: 'application/json', body: '{}' }),
      );
      await vista.getByRole('button', { name: 'Sincronizar', exact: true }).click();
      await expect(vista.getByRole('alert')).toHaveText(
        'No se pudo completar la solicitud. Intenta más tarde.',
      );
      await expect(vista.locator('.nombre-plan')).toHaveCount(0);
      await p.pagina.unroute('**/api/v1/empresa/suscripcion');
      await vista.getByRole('button', { name: 'Sincronizar', exact: true }).click();
      await expect(vista.locator('.nombre-plan')).toHaveText('Gratis');
      await p.contexto.setOffline(true);
      await expect(vista.getByRole('status')).toContainText('Conéctate para consultar el plan');
      await expect(vista.locator('.nombre-plan')).toHaveCount(0);
      await expect(vista.getByRole('button', { name: 'Sincronizar', exact: true })).toBeDisabled();
      await p.contexto.setOffline(false);
      await expect(vista.locator('.nombre-plan')).toHaveText('Gratis');
    } finally {
      await p.contexto.setOffline(false);
      await p.cerrar();
    }
  },
);

test(
  'El vendedor no ve administración y la ruta de Plan está protegida',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(1280, 800, 'light', 'vendedor', 'inicio');
    try {
      await p.pagina.goto(p.base + '/ajustes');
      await expect(
        p.pagina.locator('nu-ajustes').getByText('Plan y uso', { exact: true }),
      ).toHaveCount(0);
      await p.pagina.goto(p.base + '/ajustes/plan');
      await expect(p.pagina).toHaveURL(/\/sin-acceso\?/);
      await expect(p.pagina.locator('nu-plan')).toHaveCount(0);
    } finally {
      await p.cerrar();
    }
  },
);
