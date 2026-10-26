import { expect } from '@playwright/test';
import { crearId } from '../packages/shared/dist/index.js';
import { enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { productosStock } from './inventario-api-fixture.mjs';
/** @param {Awaited<ReturnType<import('./ui-catalogo-prueba.mjs').abrirCatalogo>>} p @param {boolean} operativo */
export async function sembrarPanel(p, operativo = false) {
  const resultado = await enEmpresa(p.cuenta.id, async () => {
    const cl = await cliente.query(
      "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Cliente sintético del panel',$2) RETURNING id",
      [p.cuenta.id, p.cuenta.membresia_id],
    );
    const reloj = await cliente.query(
      "SELECT (now() AT TIME ZONE zona_horaria)::date::text hoy,date_trunc('month',now() AT TIME ZONE zona_horaria)::date::text inicio,(date_trunc('month',now() AT TIME ZONE zona_horaria)-interval '1 month')::date::text anterior FROM empresa WHERE id=$1",
      [p.cuenta.id],
    );
    const fechas = reloj.rows[0];
    for (const [fecha, total] of [
      [fechas.inicio, '100.00'],
      [fechas.hoy, '56.60'],
      [fechas.anterior, '104.40'],
    ])
      await cliente.query(
        "INSERT INTO nota_venta(empresa_id,cliente_id,vendedor_id,creado_por,folio,estado,fecha_emision,fecha_vencimiento,subtotal,total,saldo,clave_emision,version_emision,emitida_en) VALUES($1,$2,$3,$3,$4,'emitida',$5,$5,$6,$6,$6,$7,1,now())",
        [
          p.cuenta.id,
          cl.rows[0].id,
          p.cuenta.membresia_id,
          'NV-' + crearId(),
          fecha,
          total,
          crearId(),
        ],
      );
    await cliente.query('UPDATE cliente SET saldo_cache=261.00 WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      cl.rows[0].id,
    ]);
    if (operativo) {
      for (const estado of ['enviada', 'aceptada'])
        await cliente.query(
          'INSERT INTO cotizacion(empresa_id,cliente_id,vendedor_id,folio,fecha_emision,estado) VALUES($1,$2,$3,$4,$5,$6)',
          [
            p.cuenta.id,
            cl.rows[0].id,
            p.cuenta.membresia_id,
            'COT-' + crearId(),
            fechas.hoy,
            estado,
          ],
        );
      await cliente.query(
        "INSERT INTO tarea(empresa_id,cliente_id,asignada_a,titulo,vence_en) SELECT $1,$2,$3,'Seguimiento sintético',($4::date::timestamp AT TIME ZONE zona_horaria) FROM empresa WHERE id=$1",
        [p.cuenta.id, cl.rows[0].id, p.cuenta.membresia_id, fechas.hoy],
      );
    }
    return { cliente_id: String(cl.rows[0].id), hoy: String(fechas.hoy) };
  });
  if (operativo) await productosStock(p);
  return resultado;
}
/** @param {Awaited<ReturnType<import('./ui-catalogo-prueba.mjs').abrirCatalogo>>} p */
export async function abrirPanel(p) {
  await p.pagina.goto(p.base + '/panel');
  const panel = p.pagina.locator('nu-panel').filter({ visible: true });
  await expect(
    panel.getByRole('heading', { name: 'Panel del negocio', exact: true }),
  ).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Actualizar panel', exact: true })).toBeEnabled();
  await expect(panel.getByRole('status')).toContainText('Resumen generado');
  return panel;
}
