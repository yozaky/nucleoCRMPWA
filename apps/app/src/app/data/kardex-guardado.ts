import { fechaHoraSchema, idSchema, movimientosListaSchema } from 'shared';
import type { BaseLocal } from './base-local.js';
import type { ContextoLocal } from './modelos-locales.js';
import type { DatosSesion, AmbitoDatosSesion } from './datos-sesion.js';
type Pagina = ReturnType<typeof movimientosListaSchema.parse>;
export type ConsultaKardexGuardado =
  | { tipo: 'detalle'; id: string }
  | { tipo: 'lista'; almacen_id: string; producto_id: string; q: string; cursor: string | null };
export const PREFIJO_KARDEX_GUARDADO = 'inventario:kardex:';
const normalizar = (q: ConsultaKardexGuardado): ConsultaKardexGuardado =>
  q.tipo === 'detalle'
    ? { tipo: 'detalle', id: idSchema.parse(q.id).toLowerCase() }
    : {
        tipo: 'lista',
        almacen_id: idSchema.parse(q.almacen_id).toLowerCase(),
        producto_id: idSchema.parse(q.producto_id).toLowerCase(),
        q: q.q.trim(),
        cursor: q.cursor ? idSchema.parse(q.cursor).toLowerCase() : null,
      };
/** Conserva diez consultas recientes del servidor, sin completar ni recalcular el libro. */
export class KardexGuardado {
  constructor(
    private readonly base: BaseLocal,
    private readonly contexto: ContextoLocal,
    private readonly huella: string,
  ) {}
  static async abrir(datos: DatosSesion, ambito: AmbitoDatosSesion) {
    const huella = await datos.base.transaction('r', datos.base.meta, async () => {
      await datos.base.comprobarContexto(ambito.contexto);
      return (await datos.base.meta.get('sync:acceso'))?.valor;
    });
    if (!huella || !datos.vigente(ambito)) throw new Error('No hay derechos locales comprobados.');
    return new KardexGuardado(datos.base, ambito.contexto, huella);
  }
  private async autorizar() {
    await this.base.comprobarContexto(this.contexto);
    if ((await this.base.meta.get('sync:acceso'))?.valor !== this.huella)
      throw new Error('Los derechos del historial cambiaron.');
  }
  private validar(q: ConsultaKardexGuardado, p: Pagina) {
    if (
      p.datos.some(
        (m, i) =>
          m.empresa_id !== this.contexto.empresa_id ||
          (q.tipo === 'detalle'
            ? m.id !== q.id
            : m.almacen_id !== q.almacen_id ||
              m.producto_id !== q.producto_id ||
              (q.cursor !== null && m.id <= q.cursor)) ||
          (i > 0 && m.id <= (p.datos[i - 1]?.id ?? '')),
      ) ||
      (p.siguiente_cursor !== null && p.siguiente_cursor !== p.datos.at(-1)?.id) ||
      (q.tipo === 'detalle' && (p.datos.length !== 1 || p.siguiente_cursor !== null))
    )
      throw new Error('La copia no corresponde a esta consulta.');
  }
  guardar(consulta: ConsultaKardexGuardado, entrada: Pagina) {
    const q = normalizar(consulta),
      pagina = movimientosListaSchema.parse(entrada);
    this.validar(q, pagina);
    const clave = PREFIJO_KARDEX_GUARDADO + JSON.stringify(q),
      guardada_en = new Date().toISOString();
    return this.base.transaction('rw', this.base.meta, async () => {
      await this.autorizar();
      const anteriores = await this.base.meta
        .filter((m) => m.clave.startsWith(PREFIJO_KARDEX_GUARDADO) && m.clave !== clave)
        .toArray();
      const fecha = (valor: string | null) => {
        try {
          const d: unknown = JSON.parse(valor ?? 'null');
          return d &&
            typeof d === 'object' &&
            'guardada_en' in d &&
            typeof d.guardada_en === 'string'
            ? d.guardada_en
            : '';
        } catch {
          return '';
        }
      };
      anteriores.sort(
        (a, b) => fecha(a.valor).localeCompare(fecha(b.valor)) || a.clave.localeCompare(b.clave),
      );
      await this.base.meta.bulkDelete(
        anteriores.slice(0, Math.max(0, anteriores.length - 9)).map((m) => m.clave),
      );
      await this.base.meta.put({
        clave,
        valor: JSON.stringify({ huella: this.huella, guardada_en, pagina }),
      });
      return guardada_en;
    });
  }
  leer(consulta: ConsultaKardexGuardado) {
    const q = normalizar(consulta);
    return this.base.transaction('r', this.base.meta, async () => {
      await this.autorizar();
      const fila = await this.base.meta.get(PREFIJO_KARDEX_GUARDADO + JSON.stringify(q));
      if (!fila) return null;
      const d: unknown = JSON.parse(fila.valor ?? 'null');
      if (
        !d ||
        typeof d !== 'object' ||
        !('huella' in d) ||
        !('guardada_en' in d) ||
        !('pagina' in d) ||
        Object.keys(d).length !== 3 ||
        d.huella !== this.huella
      )
        throw new Error('La copia guardada ya no está disponible.');
      const pagina = movimientosListaSchema.parse(d.pagina),
        guardada_en = fechaHoraSchema.parse(d.guardada_en);
      this.validar(q, pagina);
      return { pagina, guardada_en };
    });
  }
}
