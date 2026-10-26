import { createRequire } from 'node:module';
import { app, cliente } from './auth-fixture.mjs';
import { enEmpresa } from './crm-fixture.mjs';
import { crearId } from '../packages/shared/dist/index.js';
const requireApi = createRequire(new URL('../apps/api/package.json', import.meta.url));
/** @type {typeof import('../apps/api/src/common/tenant-context.js')} */
const { TenantContext } = requireApi('./dist/common/tenant-context.js');
/** @type {typeof import('../apps/api/src/auth/autorizacion.service.js')} */
const { AutorizacionService } = requireApi('./dist/auth/autorizacion.service.js');
/** @type {typeof import('../apps/api/src/planes/derechos.service.js')} */
const { DerechosService } = requireApi('./dist/planes/derechos.service.js');
/** @type {typeof import('../apps/api/src/panel/panel-acceso.js')} */
const { prepararPanel } = requireApi('./dist/panel/panel-acceso.js');
/** @type {typeof import('../apps/api/src/panel/panel-ventas.js')} */
export const { ventasPanel } = requireApi('./dist/panel/panel-ventas.js');
/** @type {typeof import('../apps/api/src/panel/panel-cobranza.js')} */
export const { cobranzaPanel } = requireApi('./dist/panel/panel-cobranza.js');
/** @type {typeof import('../apps/api/src/panel/panel-cotizaciones.js')} */
export const { cotizacionesPanel } = requireApi('./dist/panel/panel-cotizaciones.js');
/** @type {typeof import('../apps/api/src/panel/panel-inventario.js')} */
export const { inventarioPanel } = requireApi('./dist/panel/panel-inventario.js');
/** @type {typeof import('../apps/api/src/panel/panel-tareas.js')} */
export const { tareasPanel } = requireApi('./dist/panel/panel-tareas.js');
/** @param {CuentaPanel} p @param {string|null} cl @param {string} dia @param {'inicio'|'final'|'antes'|'despues'|'sin_fecha'} posicion @param {string} estado @param {string|null} asignada @param {boolean} eliminada */
export async function tareaPanel(
  p,
  cl,
  dia,
  posicion = 'inicio',
  estado = 'pendiente',
  asignada = p.cuenta.membresia_id,
  eliminada = false,
) {
  return enEmpresa(p.cuenta.id, () =>
    cliente.query(
      `WITH reloj AS(SELECT ($2::date::timestamp AT TIME ZONE zona_horaria) desde,(($2::date+1)::timestamp AT TIME ZONE zona_horaria) hasta FROM empresa WHERE id=$1)
    INSERT INTO tarea(empresa_id,cliente_id,titulo,vence_en,estado,asignada_a,eliminado_en)
    SELECT $1,$3,'Tarea sintética',CASE $4 WHEN 'inicio' THEN desde WHEN 'final' THEN hasta-interval '1 microsecond' WHEN 'antes' THEN desde-interval '1 microsecond' WHEN 'despues' THEN hasta ELSE NULL END,$5,$6,CASE WHEN $7 THEN now() ELSE NULL END FROM reloj`,
      [p.cuenta.id, dia, cl, posicion, estado, asignada, eliminada],
    ),
  );
}
/** @param {CuentaPanel} p @param {string} cl @param {string} fecha @param {string} estado @param {string|null} vigencia @param {string|null} vendedor @param {boolean} eliminada */
export async function cotizacionPanel(
  p,
  cl,
  fecha,
  estado = 'enviada',
  vigencia = null,
  vendedor = p.cuenta.membresia_id,
  eliminada = false,
) {
  return enEmpresa(p.cuenta.id, async () => {
    const r = await cliente.query(
      'INSERT INTO cotizacion(empresa_id,cliente_id,folio,fecha_emision,estado,vigencia_hasta,vendedor_id,creado_por,eliminado_en) VALUES($1,$2,$3,$4,$5,$6,$7,$7,CASE WHEN $8 THEN now() ELSE NULL END) RETURNING id',
      [p.cuenta.id, cl, 'COT-' + crearId(), fecha, estado, vigencia, vendedor, eliminada],
    );
    return /** @type {string} */ (r.rows[0].id);
  });
}
/** @typedef {Awaited<ReturnType<import('./crm-fixture.mjs').iniciar>>} CuentaPanel */
/** @template T @param {CuentaPanel} p @param {(c:Awaited<ReturnType<typeof prepararPanel>>)=>Promise<T>} accion */
export async function conPanel(p, accion) {
  const tenant = app.get(TenantContext);
  const rol = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT r.clave FROM membresia m JOIN rol r ON r.id=m.rol_id WHERE m.id=$1', [
      p.cuenta.membresia_id,
    ]),
  );
  return tenant.ejecutar(
    {
      empresa_id: p.cuenta.id,
      usuario_id: p.cuenta.usuario_id,
      membresia_id: p.cuenta.membresia_id,
      rol: rol.rows[0].clave,
    },
    async () =>
      accion(await prepararPanel(tenant, app.get(AutorizacionService), app.get(DerechosService))),
  );
}
/** @param {CuentaPanel} p @param {string} c @param {string} total @param {string} fecha @param {string|null} vendedor @param {boolean} eliminada */
export async function notaPanel(
  p,
  c,
  total,
  fecha,
  vendedor = p.cuenta.membresia_id,
  eliminada = false,
) {
  return enEmpresa(p.cuenta.id, async () => {
    const r = await cliente.query(
      "INSERT INTO nota_venta(empresa_id,cliente_id,vendedor_id,creado_por,folio,estado,fecha_emision,fecha_vencimiento,subtotal,total,saldo,clave_emision,version_emision,emitida_en,eliminado_en) VALUES($1,$2,$3,$3,$4,'emitida',$5,$5,$6,$6,$6,$7,1,now(),CASE WHEN $8 THEN now() ELSE NULL END) RETURNING id",
      [p.cuenta.id, c, vendedor, 'NV-' + crearId(), fecha, total, crearId(), eliminada],
    );
    return /** @type {string} */ (r.rows[0].id);
  });
}
