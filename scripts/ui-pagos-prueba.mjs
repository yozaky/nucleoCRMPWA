import { enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
/** @param {unknown} valor @returns {string[]} */
function selectores(valor) {
  if (typeof valor === 'string') return [valor];
  if (Array.isArray(valor)) return valor.flatMap(selectores);
  throw new Error('Selector de accesibilidad inválido.');
}
/** Recomprueba a la vista los controles que el borde del área desplazable recortó.
 * @param {import('@playwright/test').Page} pagina @param {string} selector @param {string} tarea @param {string|null} nombre */
export async function revisarPago(pagina, selector, tarea, nombre = null) {
  const panel = pagina.locator(selector).filter({ visible: true });
  const inicio = async () =>
    panel.evaluate(async (el) => {
      const c = el.closest('ion-content') ?? el.querySelector('ion-content');
      if (c)
        (
          await /** @type {HTMLElement & {getScrollElement:()=>Promise<HTMLElement>}} */ (
            c
          ).getScrollElement()
        ).scrollTop = 0;
    });
  await inicio();
  await pagina.evaluate(async () => {
    await globalThis.document.fonts.ready;
    await new Promise((resolve) =>
      globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(resolve)),
    );
    await Promise.all(
      globalThis.document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    );
  });
  const analizar = () =>
    new AxeBuilder({ page: pagina })
      .include(selector)
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
  const a = await analizar(),
    pendientes = [];
  for (const v of a.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')) {
    if (v.id !== 'target-size') {
      pendientes.push(v);
      continue;
    }
    for (const n of v.nodes) {
      await pagina.locator(selectores(n.target).join(' ')).scrollIntoViewIfNeeded();
      const r = await new AxeBuilder({ page: pagina })
        .include(n.target)
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      pendientes.push(
        ...r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
      );
    }
  }
  assert.deepEqual(
    pendientes.map((v) => ({
      id: v.id,
      nodos: v.nodes.map((n) => ({ selector: n.target, problema: n.failureSummary })),
    })),
    [],
  );
  assert.equal(
    await pagina.evaluate(
      () => globalThis.document.documentElement.scrollWidth > globalThis.innerWidth,
    ),
    false,
  );
  if (nombre && process.argv.includes('--capturas')) {
    await inicio();
    const carpeta = path.join(RAIZ_REPOSITORIO, 'docs/capturas', tarea);
    await mkdir(carpeta, { recursive: true });
    await pagina.screenshot({ path: path.join(carpeta, nombre + '.png'), animations: 'disabled' });
  }
}
/** @param {Awaited<ReturnType<import('./ui-catalogo-prueba.mjs').abrirCatalogo>>} p */
export function sembrarCuenta(p) {
  return enEmpresa(p.cuenta.id, async () => {
    const c = await cliente.query(
      "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id,saldo_cache) VALUES($1,'persona','Papelería sintética',$2,60.06) RETURNING id",
      [p.cuenta.id, p.cuenta.membresia_id],
    );
    await cliente.query(
      "INSERT INTO nota_venta(empresa_id,cliente_id,vendedor_id,folio,estado,fecha_emision,fecha_vencimiento,subtotal,total,saldo,clave_emision,version_emision,emitida_en,creado_por) SELECT $1,$2,$3,'NV-'||lpad(n::text,6,'0'),'emitida','2026-10-24','2026-10-24',n*10.01,n*10.01,n*10.01,'clave-'||n,1,now(),$3 FROM generate_series(1,3)n",
      [p.cuenta.id, c.rows[0].id, p.cuenta.membresia_id],
    );
    return /** @type {string} */ (c.rows[0].id);
  });
}
