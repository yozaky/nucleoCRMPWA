import {
  idSchema,
  metodosPagoListaSchema,
  notaVentaCopiaSyncSchema,
  type ClienteCobranza,
  type MonedaNegocio,
} from 'shared';
import { BaseLocal } from './base-local.js';
import type { ContextoLocal } from './modelos-locales.js';
import { AccesoPagosLocal } from './acceso-pagos-local.js';
import { ErrorEscrituraLocal } from './repositorio-local.js';
export interface NotaCapturaPago {
  id: string;
  folio: string;
  saldo: string;
  fecha_emision: string;
  emision_pendiente?: boolean;
}
const normalizar = (v: string) =>
  v.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-MX');
const CLAVE = 'pagos:metodos';
export class ReferenciasCobroLocal {
  constructor(
    private readonly base: BaseLocal,
    private readonly contexto: ContextoLocal,
  ) {}
  async huella() {
    return this.base.transaction('r', this.base.tables, async () => {
      await new AccesoPagosLocal(this.base, this.contexto).autorizar();
      const huella = (await this.base.meta.get('sync:acceso'))?.valor;
      if (!huella) throw new ErrorEscrituraLocal();
      return huella;
    });
  }
  async guardarMetodos(entrada: unknown, huella: string) {
    const datos = metodosPagoListaSchema.parse(entrada);
    return this.base.transaction('rw', this.base.tables, async () => {
      if ((await this.huella()) !== huella) throw new ErrorEscrituraLocal();
      await this.base.meta.put({ clave: CLAVE, valor: JSON.stringify({ huella, datos }) });
    });
  }
  async metodos() {
    return this.base.transaction('r', this.base.tables, async () => {
      const huella = await this.huella(),
        fila = await this.base.meta.get(CLAVE);
      if (!fila?.valor) return [];
      const d: unknown = JSON.parse(fila.valor);
      if (
        !d ||
        typeof d !== 'object' ||
        !('huella' in d) ||
        !('datos' in d) ||
        Object.keys(d).length !== 2 ||
        d.huella !== huella
      )
        throw new ErrorEscrituraLocal();
      return metodosPagoListaSchema.parse(d.datos).datos;
    });
  }
  async clientes(q = '', cursor: string | null = null) {
    if (cursor) cursor = idSchema.parse(cursor);
    return this.base.transaction('r', this.base.tables, async () => {
      const acceso = new AccesoPagosLocal(this.base, this.contexto);
      await acceso.autorizar();
      const filas: ClienteCobranza[] = [];
      for (const f of await this.base
        .entidad('cliente')
        .where('empresa_id')
        .equals(this.contexto.empresa_id)
        .sortBy('id')) {
        if (cursor && f.id <= cursor) continue;
        try {
          const { cliente } = await acceso.cliente(f.id);
          if (
            q &&
            !normalizar(cliente.nombre + ' ' + (cliente.telefono ?? '')).includes(normalizar(q))
          )
            continue;
          filas.push({
            id: cliente.id,
            nombre: cliente.nombre,
            telefono: cliente.telefono,
            saldo: cliente.saldo_cache,
          });
          if (filas.length === 51) break;
        } catch (e) {
          if (!(e instanceof ErrorEscrituraLocal)) throw e;
        }
      }
      return {
        datos: filas.slice(0, 50),
        siguiente_cursor: filas.length > 50 ? (filas[49]?.id ?? null) : null,
      };
    });
  }
  async cliente(id: string) {
    return this.base.transaction('r', this.base.tables, async () => {
      const { cliente } = await new AccesoPagosLocal(this.base, this.contexto).cliente(
        idSchema.parse(id),
      );
      return {
        id: cliente.id,
        nombre: cliente.nombre,
        telefono: cliente.telefono,
        saldo: cliente.saldo_cache,
      };
    });
  }
  async notas(cliente_id: string, cursor: string | null = null, moneda?: MonedaNegocio) {
    if (cursor) cursor = idSchema.parse(cursor);
    return this.base.transaction('r', this.base.tables, async () => {
      const acceso = new AccesoPagosLocal(this.base, this.contexto);
      await acceso.cliente(idSchema.parse(cliente_id));
      const filas: NotaCapturaPago[] = [];
      for (const f of await this.base
        .entidad('nota_venta')
        .where('empresa_id')
        .equals(this.contexto.empresa_id)
        .sortBy('id')) {
        if (cursor && f.id <= cursor) continue;
        const n = notaVentaCopiaSyncSchema.safeParse(f.datos);
        if (!n.success || n.data.cliente_id !== cliente_id || (moneda && n.data.moneda !== moneda))
          continue;
        try {
          const d = await acceso.nota(f.id, cliente_id);
          if (d.saldo === '0.00') continue;
          filas.push({
            id: d.id,
            folio: d.folio,
            saldo: d.saldo,
            fecha_emision: d.fecha_emision,
            emision_pendiente: d.emision_pendiente,
          });
          if (filas.length === 51) break;
        } catch (e) {
          if (!(e instanceof ErrorEscrituraLocal)) throw e;
        }
      }
      return {
        datos: filas.slice(0, 50),
        siguiente_cursor: filas.length > 50 ? (filas[49]?.id ?? null) : null,
      };
    });
  }
}
