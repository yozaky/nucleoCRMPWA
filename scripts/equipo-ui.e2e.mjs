import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { correos, cuentaVerificada, empresaDelCorreo, entrada } from './auth-fixture.mjs';
import { abrirCatalogo, cliente, enEmpresa } from './ui-catalogo-prueba.mjs';
import { revisarPago as revisarVista } from './ui-pagos-prueba.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';

/** @param {import('@playwright/test').Page} pagina @param {string} nombre */
async function capturarFormulario(pagina, nombre) {
  if (!process.argv.includes('--capturas')) return;
  const carpeta = path.join(RAIZ_REPOSITORIO, 'tmp');
  await mkdir(carpeta, { recursive: true });
  await pagina.screenshot({
    path: path.join(carpeta, `equipo-${nombre}.png`),
    animations: 'disabled',
  });
}

/** @param {string} empresa @param {string} nombre @param {'vendedor'|'contador'|'dueno'} rol */
async function agregarMiembro(empresa, nombre, rol = 'vendedor') {
  const datos = await cuentaVerificada(),
    cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  const id = await enEmpresa(empresa, async () => {
    await cliente.query('UPDATE usuario SET nombre=$2 WHERE id=$1', [cuenta.usuario_id, nombre]);
    const r = await cliente.query(
      "INSERT INTO membresia(empresa_id,usuario_id,rol_id,estado,alcance_datos) VALUES($1,$2,(SELECT id FROM rol WHERE empresa_id IS NULL AND clave=$3),'activa',$4) RETURNING id",
      [empresa, cuenta.usuario_id, rol, rol === 'vendedor' ? 'propios' : 'todos'],
    );
    return /** @type {string} */ (r.rows[0].id);
  });
  return { id, correo: datos.correo };
}
/** @param {import('@playwright/test').Page} pagina @param {string} campo @param {string} opcion */
async function elegir(pagina, campo, opcion) {
  await pagina.locator(`nu-equipo ion-select[name="${campo}"]`).click();
  await pagina.getByRole('radio', { name: opcion, exact: true }).click();
  await expect(pagina.locator('ion-popover')).toHaveCount(0);
}
/** @param {import('@playwright/test').Page} pagina @param {string} nombre */
async function confirmar(pagina, nombre) {
  const alerta = pagina.locator('ion-alert').filter({ visible: true });
  await alerta.getByRole('button', { name: nombre, exact: true }).click();
  await expect(alerta).toHaveCount(0);
}

for (const existente of [false, true])
  test(
    `El Vendedor acepta el enlace y ve sus permisos con ${existente ? 'su cuenta existente' : 'una cuenta nueva'}`,
    { timeout: 180000 },
    async () => {
      const p = await abrirCatalogo(1280, 800, 'light', 'dueno', 'negocio');
      try {
        await p.pagina.goto(p.base + '/ajustes');
        const dueno = p.pagina.getByRole('region', { name: 'Tu cuenta' });
        await expect(dueno.getByText('Dueño o dueña', { exact: true })).toBeVisible();
        const nombreNegocio = await dueno.locator('.perfil-negocio-nombre').innerText();
        await dueno.locator('summary').press('Enter');
        const permisosDueno = dueno.getByRole('list', { name: 'Permisos asignados' });
        await expect(permisosDueno.getByText('Administrar equipo e invitaciones')).toBeVisible();
        await expect(
          permisosDueno.getByRole('listitem').filter({ hasText: 'Consultar clientes' }),
        ).toContainText('Todo el negocio');
        await expect(permisosDueno.getByText('Registrar y aplicar pagos')).toBeVisible();

        await p.pagina.getByRole('link', { name: 'Equipo e invitaciones' }).click();
        const equipo = p.pagina.locator('nu-equipo').filter({ visible: true });
        const datos = existente ? await cuentaVerificada() : entrada();
        const nombre = 'Vendedor invitado';
        const propio = existente ? await empresaDelCorreo(datos.correo) : undefined;
        if (propio) {
          await enEmpresa(propio.id, () =>
            cliente.query(
              "UPDATE empresa SET nombre_comercial='Negocio propio del Vendedor' WHERE id=$1",
              [propio.id],
            ),
          );
        }
        correos.length = 0;
        await equipo.getByRole('button', { name: 'Invitar persona' }).click();
        await equipo.getByRole('textbox', { name: 'Correo de la persona' }).fill(datos.correo);
        await equipo.getByRole('button', { name: 'Enviar invitación' }).click();
        await expect(
          equipo.getByText('Si el correo puede recibirla', { exact: false }),
        ).toBeVisible();
        assert.equal(correos[0]?.destinatario, datos.correo);
        const enlace = correos[0]?.texto.split('\n').find((linea) => linea.startsWith('http'));
        assert.ok(enlace);

        const navegador = p.contexto.browser();
        assert.ok(navegador);
        const contextoInvitado = await navegador.newContext({
          viewport: { width: 1280, height: 800 },
          colorScheme: 'light',
          serviceWorkers: 'block',
          reducedMotion: 'reduce',
        });
        await contextoInvitado.addInitScript(() => {
          globalThis.localStorage.setItem('nu_guia_completada', '1');
        });
        const pagina = await contextoInvitado.newPage();
        await pagina.goto(p.base + '/acceso/invitacion');
        const invitacion = pagina.locator('nu-invitacion').filter({ visible: true });
        await expect(invitacion.getByRole('status')).toContainText('Abre el enlace del correo');
        await expect(invitacion.getByRole('button', { name: 'Aceptar invitación' })).toHaveCount(0);
        await pagina.goto(enlace);
        await expect(invitacion.getByRole('heading', { name: 'Aceptar invitación' })).toBeVisible();
        await expect(invitacion.getByRole('main')).toHaveCount(1);
        await expect(pagina).toHaveURL(p.base + '/acceso/invitacion');
        const terminos = invitacion
          .locator('summary')
          .filter({ hasText: 'Leer términos y encargo' });
        await terminos.press('Enter');
        await expect(invitacion.getByRole('heading', { name: 'Términos de uso' })).toBeVisible();
        await terminos.press('Enter');
        const aceptar = invitacion.getByRole('button', { name: 'Aceptar invitación', exact: true });
        for (const tema of /** @type {const} */ (['light', 'dark']))
          for (const [width, height] of /** @type {const} */ ([
            [375, 812],
            [768, 1024],
            [1280, 800],
          ])) {
            await pagina.setViewportSize({ width, height });
            await pagina.emulateMedia({ colorScheme: tema });
            await revisarVista(pagina, 'nu-invitacion', 'T1.7f');
          }
        if (!existente) await invitacion.getByLabel('Tu nombre', { exact: true }).fill(nombre);
        await invitacion.getByLabel('Contraseña', { exact: true }).fill(datos.password);
        await aceptar.click();
        await expect(invitacion.getByRole('alert')).toContainText('aviso de privacidad');
        await invitacion
          .getByRole('checkbox', { name: 'Acepto los términos', exact: false })
          .click();
        await invitacion.getByRole('checkbox', { name: 'Acepto el aviso de privacidad' }).click();
        const aceptada = pagina.waitForResponse(
          (respuesta) =>
            respuesta.url().endsWith('/api/v1/invitaciones/aceptar') &&
            respuesta.request().method() === 'POST',
        );
        await aceptar.click();
        assert.equal((await aceptada).status(), 200);
        await expect(invitacion.getByRole('status')).toContainText('Invitación aceptada.');
        await expect(pagina).toHaveURL(p.base + '/acceso/invitacion');
        if (propio) {
          for (const [empresa, clienteNombre] of [
            [propio.id, 'Cliente del negocio propio'],
            [p.cuenta.id, 'Cliente del negocio invitador'],
          ]) {
            assert.ok(empresa && clienteNombre);
            await enEmpresa(empresa, () =>
              cliente.query(
                `INSERT INTO cliente (empresa_id, tipo, nombre, responsable_id)
                 SELECT $1, 'persona', $2, id FROM membresia WHERE empresa_id=$1 AND usuario_id=$3`,
                [empresa, clienteNombre, propio.usuario_id],
              ),
            );
          }
        }
        await invitacion.getByRole('link', { name: 'Iniciar sesión', exact: true }).click();
        if (existente) {
          await expect(
            pagina.getByText('Entra con el correo que recibió la invitación.'),
          ).toBeVisible();
          for (const tema of /** @type {const} */ (['light', 'dark']))
            for (const [width, height] of /** @type {const} */ ([
              [375, 812],
              [768, 1024],
              [1280, 800],
            ])) {
              await pagina.setViewportSize({ width, height });
              await pagina.emulateMedia({ colorScheme: tema });
              await revisarVista(pagina, 'nu-login', 'T1.7g1');
            }
        }
        await pagina.getByLabel('Correo electrónico', { exact: true }).fill(datos.correo);
        await pagina.getByLabel('Contraseña', { exact: true }).fill(datos.password);
        await pagina.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
        await expect(pagina.getByRole('heading', { name: 'Inicio', exact: true })).toBeVisible();
        await pagina.locator('#inicio-ajustes').click();
        const invitado = pagina.getByRole('region', { name: 'Tu cuenta' });
        await expect(invitado.getByText('Vendedor', { exact: true })).toBeVisible();
        await expect(invitado.getByText(nombreNegocio, { exact: true })).toBeVisible();
        await expect(invitado.locator('summary')).toHaveText('Permisos del negocio');
        await invitado.locator('summary').press('Enter');
        const permisosVendedor = invitado.getByRole('list', { name: 'Permisos asignados' });
        const clientes = permisosVendedor
          .getByRole('listitem')
          .filter({ hasText: 'Consultar clientes' });
        await expect(clientes).toContainText('Solo tus registros');
        await expect(permisosVendedor.getByText('Administrar equipo e invitaciones')).toHaveCount(
          0,
        );
        await expect(permisosVendedor.getByText('Registrar y aplicar pagos')).toHaveCount(0);

        if (existente) {
          await invitado.getByRole('button', { name: 'Cambiar de negocio' }).click();
          const selector = pagina.locator('.perfil-selector');
          await expect(
            selector.getByText('Vendedor · Negocio activo', { exact: true }),
          ).toBeVisible();
          const elegirPropio = selector.getByRole('button', {
            name: /Negocio propio del Vendedor/,
          });
          await expect(elegirPropio).toHaveAccessibleName(
            /Negocio propio del Vendedor.*Dueño o dueña/,
          );
          await pagina.waitForLoadState('networkidle');
          await expect(pagina.locator('ion-toast')).toHaveCount(0);
          for (const tema of /** @type {const} */ (['light', 'dark']))
            for (const [width, height] of /** @type {const} */ ([
              [375, 812],
              [768, 1024],
              [1280, 800],
            ])) {
              await pagina.setViewportSize({ width, height });
              await pagina.emulateMedia({ colorScheme: tema });
              await revisarVista(
                pagina,
                '.perfil-cuenta',
                'T1.7g2',
                `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
              );
            }

          const otra = await contextoInvitado.newPage();
          await otra.goto(p.base + '/ajustes');
          const otraCuenta = otra.getByRole('region', { name: 'Tu cuenta' });
          await expect(otraCuenta.getByText('Vendedor', { exact: true })).toBeVisible();
          await elegirPropio.click();
          await expect(pagina).toHaveURL(p.base + '/inicio');
          await expect(otraCuenta.getByText('Dueño o dueña', { exact: true })).toBeVisible();
          await otra.close();
          await pagina.locator('#inicio-ajustes').click();
          await expect(invitado.locator('.perfil-negocio-nombre')).toHaveText(
            'Negocio propio del Vendedor',
          );
          await expect(invitado.getByText('Dueño o dueña', { exact: true })).toBeVisible();
          await invitado.locator('summary').press('Enter');
          await expect(
            permisosVendedor.getByText('Administrar equipo e invitaciones'),
          ).toBeVisible();

          await pagina.goto(p.base + '/clientes');
          const lista = pagina.locator('nu-clientes').filter({ visible: true });
          await expect(
            lista.getByText('Cliente del negocio propio', { exact: true }),
          ).toBeVisible();
          await expect(
            lista.getByText('Cliente del negocio invitador', { exact: true }),
          ).toHaveCount(0);
          await pagina.goto(p.base + '/ajustes');
          await invitado.getByRole('button', { name: 'Cambiar de negocio' }).click();
          await selector.getByRole('button', { name: new RegExp(nombreNegocio) }).click();
          await expect(pagina).toHaveURL(p.base + '/inicio');
          await pagina.locator('#inicio-ajustes').click();
          await expect(invitado.locator('.perfil-negocio-nombre')).toHaveText(nombreNegocio);
          await expect(invitado.getByText('Vendedor', { exact: true })).toBeVisible();
          await invitado.locator('summary').press('Enter');
          await expect(clientes).toContainText('Solo tus registros');
          await expect(permisosVendedor.getByText('Administrar equipo e invitaciones')).toHaveCount(
            0,
          );
          await pagina.goto(p.base + '/clientes');
          await expect(
            lista.getByText('Cliente del negocio invitador', { exact: true }),
          ).toBeVisible();
          await expect(lista.getByText('Cliente del negocio propio', { exact: true })).toHaveCount(
            0,
          );
          return;
        }

        await pagina.waitForLoadState('networkidle');
        await expect(pagina.locator('ion-toast')).toHaveCount(0);
        for (const tema of /** @type {const} */ (['light', 'dark']))
          for (const [width, height] of /** @type {const} */ ([
            [375, 812],
            [768, 1024],
            [1280, 800],
          ])) {
            await pagina.setViewportSize({ width, height });
            await pagina.emulateMedia({ colorScheme: tema });
            await revisarVista(pagina, '.perfil-cuenta', 'T1.7e');
          }

        await equipo.getByRole('button', { name: 'Buscar', exact: true }).click();
        await equipo.getByRole('button', { name: `Administrar acceso de ${nombre}` }).click();
        await elegir(p.pagina, 'alcance', 'Todos los del negocio');
        await equipo.getByRole('switch', { name: 'Permitir registrar cobros' }).click();
        await equipo.getByRole('button', { name: 'Guardar acceso' }).click();
        await expect(equipo.getByText('Acceso actualizado.', { exact: true })).toBeVisible();

        await pagina.reload();
        await invitado.locator('summary').press('Enter');
        await expect(clientes).toContainText('Todo el negocio');
        await expect(
          permisosVendedor.getByRole('listitem').filter({ hasText: 'Registrar y aplicar pagos' }),
        ).toContainText('Solo tus registros');
        await expect(permisosVendedor.getByText('Administrar equipo e invitaciones')).toHaveCount(
          0,
        );
      } finally {
        await p.cerrar();
      }
    },
  );

test(
  'Equipo administra accesos e invita mediante la API real; seis capturas y formularios accesibles',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(1280, 800, 'light', 'dueno', 'negocio');
    try {
      const vendedor = await agregarMiembro(p.cuenta.id, 'Vendedor sintético');
      await agregarMiembro(p.cuenta.id, 'Contadora sintética', 'contador');
      await p.pagina.goto(p.base + '/ajustes');
      await p.pagina
        .locator('nu-ajustes')
        .getByRole('link', { name: 'Equipo e invitaciones', exact: true })
        .click();
      const v = p.pagina.locator('nu-equipo').filter({ visible: true });
      await expect(v.getByRole('status')).toHaveText('3 personas en esta página');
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
            'nu-equipo',
            'T1.7d',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
        }
      await v
        .getByRole('searchbox', { name: 'Buscar por nombre o correo', exact: true })
        .fill(vendedor.correo);
      await v.getByRole('button', { name: 'Buscar', exact: true }).click();
      await expect(v.getByRole('status')).toHaveText('1 persona en esta página');
      await v
        .getByRole('button', { name: 'Administrar acceso de Vendedor sintético', exact: true })
        .click();
      await elegir(p.pagina, 'alcance', 'Todos los del negocio');
      await v.getByRole('switch', { name: 'Permitir registrar cobros', exact: true }).click();
      await expect(
        v.getByRole('switch', { name: 'Permitir registrar cobros', exact: true }),
      ).toBeChecked();
      await revisarVista(p.pagina, 'nu-equipo', 'T1.7d');
      await capturarFormulario(p.pagina, 'edicion-1280');
      await v.getByRole('button', { name: 'Guardar acceso', exact: true }).click();
      await expect(v.getByText('Acceso actualizado.', { exact: true })).toBeVisible();
      const r = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT alcance_datos,puede_cobrar FROM membresia WHERE id=$1', [
          vendedor.id,
        ]),
      );
      assert.deepEqual(r.rows[0], { alcance_datos: 'todos', puede_cobrar: true });
      await v
        .getByRole('button', { name: 'Administrar acceso de Vendedor sintético', exact: true })
        .click();
      await elegir(p.pagina, 'rol', 'Caja o almacén');
      await v.getByRole('button', { name: 'Guardar acceso', exact: true }).click();
      await confirmar(p.pagina, 'Cambiar acceso');
      await expect(v.getByText('Acceso actualizado.', { exact: true })).toBeVisible();
      await expect(v.locator('tbody')).toContainText('Caja o almacén');
      await v
        .getByRole('button', { name: 'Administrar acceso de Vendedor sintético', exact: true })
        .click();
      await elegir(p.pagina, 'estado', 'Suspendida');
      await v.getByRole('button', { name: 'Guardar acceso', exact: true }).click();
      await confirmar(p.pagina, 'Suspender acceso');
      await expect(v.getByText('Acceso actualizado.', { exact: true })).toBeVisible();
      await expect(v.locator('tbody .estado')).toHaveText('Suspendida');
      await v.getByRole('button', { name: 'Invitar persona', exact: true }).click();
      const correo = `invitacion-ui-${randomUUID()}@ejemplo.invalid`;
      await v.getByRole('textbox', { name: 'Correo de la persona', exact: true }).fill(correo);
      await elegir(p.pagina, 'rol', 'Contador');
      const ayuda = v.getByRole('button', { name: 'Ayuda sobre Correo de la persona' });
      await ayuda.click();
      await expect(
        v.getByRole('textbox', { name: 'Correo de la persona' }),
      ).toHaveAccessibleDescription(/siete días/);
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarVista(p.pagina, 'nu-equipo', 'T-UX.9j', `${width}-${tema}`);
        }
      await ayuda.press('Escape');
      await expect(ayuda).toBeFocused();
      await revisarVista(p.pagina, 'nu-equipo', 'T1.7d');
      await capturarFormulario(p.pagina, 'invitacion-1280');
      await p.pagina.setViewportSize({ width: 375, height: 812 });
      await p.pagina.emulateMedia({ colorScheme: 'light' });
      await revisarVista(p.pagina, 'nu-equipo', 'T1.7d');
      await capturarFormulario(p.pagina, 'invitacion-375');
      await v.getByRole('button', { name: 'Enviar invitación', exact: true }).click();
      await expect(
        v.getByText(
          'Si el correo puede recibirla, se enviará una invitación para entrar al negocio.',
          { exact: true },
        ),
      ).toBeVisible();
      assert.ok(
        correos.some((c) => c.destinatario === correo && c.asunto === 'Invitación a Núcleo'),
      );
    } finally {
      await p.cerrar();
    }
  },
);

test(
  'Equipo conserva propuestas ante 409, protege al último dueño y explica el cupo sin perder el formulario',
  { timeout: 150000 },
  async () => {
    const p = await abrirCatalogo(1280, 800, 'light');
    try {
      const m = await agregarMiembro(p.cuenta.id, 'Vendedor para conflicto');
      await p.pagina.goto(p.base + '/ajustes/equipo');
      const v = p.pagina.locator('nu-equipo').filter({ visible: true });
      await v
        .getByRole('button', { name: 'Administrar acceso de Vendedor para conflicto', exact: true })
        .click();
      await v.getByRole('switch', { name: 'Permitir registrar cobros', exact: true }).click();
      await expect(
        v.getByRole('switch', { name: 'Permitir registrar cobros', exact: true }),
      ).toBeChecked();
      await enEmpresa(p.cuenta.id, () =>
        cliente.query("UPDATE membresia SET alcance_datos='todos' WHERE id=$1", [m.id]),
      );
      await v.getByRole('button', { name: 'Guardar acceso', exact: true }).click();
      await expect(v.getByRole('alert')).toContainText('Otra persona cambió este acceso');
      await expect(
        v.getByRole('switch', { name: 'Permitir registrar cobros', exact: true }),
      ).toBeChecked();
      await expect(v.getByRole('button', { name: 'Guardar acceso', exact: true })).toBeDisabled();
      await v
        .getByRole('button', { name: 'Descartar propuesta y actualizar lista', exact: true })
        .click();
      await confirmar(p.pagina, 'Descartar cambios');
      await v.locator('#equipo-editar-' + p.cuenta.membresia_id).click();
      await elegir(p.pagina, 'estado', 'Suspendida');
      await v.getByRole('button', { name: 'Guardar acceso', exact: true }).click();
      await confirmar(p.pagina, 'Suspender acceso');
      await expect(v.getByRole('alert')).toContainText('al menos un dueño activo');
      await v.getByRole('button', { name: 'Volver al equipo', exact: true }).click();
      await confirmar(p.pagina, 'Descartar cambios');
      await v.getByRole('button', { name: 'Invitar persona', exact: true }).click();
      await v.locator('ion-select[name="rol"]').click();
      await expect(p.pagina.getByRole('radio', { name: 'Contador', exact: true })).toBeDisabled();
      await p.pagina.keyboard.press('Escape');
      await expect(p.pagina.locator('ion-popover')).toHaveCount(0);
      const correo = `cupo-ui-${randomUUID()}@ejemplo.invalid`;
      await v.getByRole('textbox', { name: 'Correo de la persona', exact: true }).fill(correo);
      await p.contexto.setOffline(true);
      await expect(
        v.getByRole('button', { name: 'Enviar invitación', exact: true }),
      ).toBeDisabled();
      await expect(
        v.getByRole('textbox', { name: 'Correo de la persona', exact: true }),
      ).toHaveValue(correo);
      await p.contexto.setOffline(false);
      await v.getByRole('button', { name: 'Enviar invitación', exact: true }).click();
      await expect(v.getByRole('alert')).toContainText('Se alcanzó el límite de usuarios');
      await expect(
        v.getByRole('textbox', { name: 'Correo de la persona', exact: true }),
      ).toHaveValue(correo);
      await v.getByRole('button', { name: 'Volver al equipo', exact: true }).click();
      await confirmar(p.pagina, 'Descartar cambios');
    } finally {
      await p.contexto.setOffline(false);
      await p.cerrar();
    }
  },
);

test(
  'Equipo respeta el modo de consulta y retira la lista al perder conexión',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(768, 1024, 'dark');
    try {
      await enEmpresa(p.cuenta.id, () =>
        cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
      );
      await p.pagina.goto(p.base + '/ajustes/equipo');
      const v = p.pagina.locator('nu-equipo').filter({ visible: true });
      await expect(v.getByRole('status').filter({ hasText: '1 persona' })).toBeVisible();
      await expect(v.getByRole('button', { name: 'Invitar persona', exact: true })).toBeDisabled();
      await p.contexto.setOffline(true);
      await expect(v.getByRole('status')).toHaveText(
        'Conéctate para consultar y administrar el equipo.',
      );
      await expect(v.locator('ion-list')).toHaveCount(0);
      await p.contexto.setOffline(false);
      await expect(v.getByRole('status').filter({ hasText: '1 persona' })).toBeVisible();
    } finally {
      await p.contexto.setOffline(false);
      await p.cerrar();
    }
  },
);

test('Caja no ve el equipo y la ruta directa se rechaza', { timeout: 120000 }, async () => {
  const p = await abrirCatalogo(1280, 800, 'light', 'caja_almacen', 'negocio');
  try {
    await p.pagina.goto(p.base + '/ajustes');
    await expect(
      p.pagina.locator('nu-ajustes').getByText('Equipo e invitaciones', { exact: true }),
    ).toHaveCount(0);
    await p.pagina.goto(p.base + '/ajustes/equipo');
    await expect(p.pagina).toHaveURL(/\/sin-acceso\?/);
    await expect(p.pagina.locator('nu-equipo')).toHaveCount(0);
  } finally {
    await p.cerrar();
  }
});

test(
  'Cambiar el rol propio revalida la sesión y retira la administración',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(1280, 800, 'light', 'dueno', 'negocio');
    try {
      await agregarMiembro(p.cuenta.id, 'Otro dueño sintético', 'dueno');
      await p.pagina.goto(p.base + '/ajustes/equipo');
      const v = p.pagina.locator('nu-equipo').filter({ visible: true });
      await v.locator('#equipo-editar-' + p.cuenta.membresia_id).click();
      await elegir(p.pagina, 'rol', 'Vendedor');
      await v.getByRole('button', { name: 'Guardar acceso', exact: true }).click();
      await confirmar(p.pagina, 'Cambiar acceso');
      await expect(p.pagina).toHaveURL(p.base + '/inicio');
      await expect(
        p.pagina.locator('nu-inicio').getByText('Vendedor', { exact: true }),
      ).toBeVisible();
      await p.pagina.goto(p.base + '/ajustes/equipo');
      await expect(p.pagina).toHaveURL(/\/sin-acceso\?/);
    } finally {
      await p.cerrar();
    }
  },
);
