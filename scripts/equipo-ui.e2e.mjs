import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { correos, cuentaVerificada, empresaDelCorreo } from './auth-fixture.mjs';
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
