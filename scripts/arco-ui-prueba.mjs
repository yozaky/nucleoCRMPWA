import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { authAccesoRespuestaSchema } from '../packages/shared/dist/index.js';
import { post } from './auth-fixture.mjs';
import { enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
/** @param {Awaited<ReturnType<import('./ui-catalogo-prueba.mjs').abrirCatalogo>>} p */
export async function cuentaArco(p) {
  const r = await cliente.query('SELECT correo FROM usuario WHERE id=$1', [p.cuenta.usuario_id]);
  const login = await post(
    'login',
    { correo: r.rows[0].correo, password: 'Frase sintética segura 42' },
    { 'X-Client': 'native' },
  );
  assert.equal(login.status, 200);
  const token = authAccesoRespuestaSchema.parse(await login.json()).access_token;
  const c = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Titular sintético ARCO',$2) RETURNING id",
      [p.cuenta.id, p.cuenta.membresia_id],
    ),
  );
  return { token, cuenta: p.cuenta, cliente_id: /** @type {string} */ (c.rows[0].id) };
}
/** @param {import('@playwright/test').Page} pagina @param {string} selector @param {string} label @param {string} opcion */
export async function seleccionarArco(pagina, selector, label, opcion) {
  await pagina.locator(`${selector} ion-select[label="${label}"]`).click();
  await pagina.getByRole('radio', { name: opcion, exact: true }).click();
  await expect(pagina.locator('ion-popover')).toBeHidden();
}
/** @param {import('@playwright/test').Page} pagina @param {string} verbo */
export async function confirmarArco(pagina, verbo) {
  const a = pagina.getByRole('alertdialog');
  await expect(a).toBeVisible();
  await a.getByRole('button', { name: verbo, exact: true }).click();
  await expect(a).toBeHidden();
}
