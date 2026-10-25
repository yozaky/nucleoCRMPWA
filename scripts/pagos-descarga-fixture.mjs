import { crearId } from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { enEmpresa } from './crm-fixture.mjs';
/** @param {Awaited<ReturnType<import('./crm-fixture.mjs').iniciar>>} p @param {string} c @param {{cantidad?:number,autor?:string|null,dias?:number,folio_base?:number}} opciones */
export async function sembrarRecibos(p, c, opciones = {}) {
  return enEmpresa(p.cuenta.id, async () => {
    const ids = [];
    for (let n = 0; n < (opciones.cantidad ?? 1); n++) {
      const id = crearId();
      await cliente.query(
        "INSERT INTO pago(id,empresa_id,cliente_id,folio_recibo,metodo_clave,fecha_pago,monto,clave_idempotencia,solicitud_hash,creado_por,registrado_por) SELECT $1,$2,$3,$4,'efectivo',(now() AT TIME ZONE zona_horaria)::date-$5::int,10.01,$6,$7,$8,$8 FROM empresa WHERE id=$2",
        [
          id,
          p.cuenta.id,
          c,
          opciones.folio_base === undefined
            ? 'REC-' + id
            : 'REC-' + String(opciones.folio_base + n).padStart(6, '0'),
          opciones.dias ?? 0,
          crearId(),
          'a'.repeat(64),
          opciones.autor === undefined ? p.cuenta.membresia_id : opciones.autor,
        ],
      );
      ids.push(id);
    }
    return ids;
  });
}
