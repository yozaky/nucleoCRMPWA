import { liveQuery } from 'dexie';
import {
  crearId,
  fechaHoraSchema,
  panelResumenSchema,
  type Capacidad,
  type Permiso,
  type PanelResumen,
} from 'shared';
import type { BaseLocal } from './base-local.js';
import type { ContextoLocal } from './modelos-locales.js';
import type { DatosSesion, AmbitoDatosSesion } from './datos-sesion.js';
import { leerSesionGuardada } from './lectura-sesion.js';
export interface CopiaPanel {
  resumen: PanelResumen;
  guardada_en: string;
}
const CLAVE = 'panel:resumen',
  GENERACION = 'panel:generacion';
export class PanelGuardado {
  private constructor(
    private readonly base: BaseLocal,
    private readonly contexto: ContextoLocal,
    private readonly huella: string,
    private readonly generacion: string,
  ) {}
  static async abrir(datos: DatosSesion, ambito: AmbitoDatosSesion) {
    const cache = await datos.base.transaction('rw', datos.base.meta, async () => {
      await datos.base.comprobarContexto(ambito.contexto);
      const huella = (await datos.base.meta.get('sync:acceso'))?.valor;
      if (!huella || !datos.vigente(ambito)) throw new Error('No hay acceso local al panel.');
      let generacion = (await datos.base.meta.get(GENERACION))?.valor;
      if (!generacion) {
        generacion = crearId();
        await datos.base.meta.put({ clave: GENERACION, valor: generacion });
      }
      const c = new PanelGuardado(datos.base, ambito.contexto, huella, generacion);
      await c.autorizar();
      return c;
    });
    if (!datos.vigente(ambito)) throw new Error('El acceso al panel cambió.');
    return cache;
  }
  private async autorizar() {
    await this.base.comprobarContexto(this.contexto);
    const s = leerSesionGuardada((await this.base.meta.get('sesion:lectura'))?.valor);
    if (
      !s ||
      s.epoca !== this.contexto.epoca ||
      s.huella !== this.huella ||
      (await this.base.meta.get('sync:acceso'))?.valor !== this.huella ||
      (await this.base.meta.get(GENERACION))?.valor !== this.generacion ||
      s.lectura.empresa.id !== this.contexto.empresa_id ||
      s.lectura.usuario.id !== this.contexto.usuario_id ||
      s.lectura.membresia.id !== this.contexto.membresia_id ||
      s.lectura.modo === 'exportacion' ||
      !s.lectura.capacidades.includes('panel') ||
      !s.lectura.permisos.some((p) => p.clave === 'panel.ver')
    )
      throw new Error('Los derechos del panel cambiaron. Vuelve a sincronizar.');
    return s.lectura;
  }
  private async validar(r: PanelResumen) {
    const s = await this.autorizar();
    const permite = (cap: Capacidad, ...permisos: Permiso[]) =>
      s.capacidades.includes(cap) && permisos.every((k) => s.permisos.some((p) => p.clave === k));
    const alcance = s.permisos.find((p) => p.clave === 'panel.ver')?.alcance;
    if (
      r.alcance !== alcance ||
      r.zona_horaria !== (await this.base.meta.get('empresa:zona_horaria'))?.valor ||
      (r.moneda ?? 'MXN') !== (s.empresa.moneda ?? 'MXN') ||
      (r.ventas !== null && !permite('ventas', 'ventas.ver', 'clientes.ver')) ||
      (r.cobranza !== null && !permite('ventas', 'cobranza.ver', 'clientes.ver')) ||
      (r.cotizaciones !== null && !permite('ventas', 'ventas.ver', 'clientes.ver')) ||
      (r.inventario !== null && !permite('inventario', 'inventario.ver')) ||
      (r.tareas !== null &&
        (!permite('crm', 'crm.tareas', 'clientes.ver') ||
          !s.capacidades.includes('crm_avanzado') ||
          r.tareas.alcance !==
            (alcance === 'propios' ||
            s.permisos.find((p) => p.clave === 'crm.tareas')?.alcance === 'propios'
              ? 'propios'
              : 'todos')))
    )
      throw new Error('La copia no corresponde a los derechos actuales del panel.');
  }
  guardar(entrada: unknown) {
    const resumen = panelResumenSchema.parse(entrada),
      guardada_en = new Date().toISOString();
    return this.base.transaction('rw', this.base.meta, async () => {
      await this.validar(resumen);
      let anterior: CopiaPanel | null = null;
      try {
        anterior = await this.leerCopia();
      } catch {
        // Una copia dañada puede reemplazarse, pero el acceso se vuelve a comprobar.
        await this.autorizar();
      }
      if (anterior && Date.parse(anterior.resumen.generado_en) > Date.parse(resumen.generado_en))
        return anterior.guardada_en;
      await this.base.meta.put({
        clave: CLAVE,
        valor: JSON.stringify({
          huella: this.huella,
          generacion: this.generacion,
          guardada_en,
          resumen,
        }),
      });
      return guardada_en;
    });
  }
  retirar() {
    return this.base.transaction('rw', this.base.meta, async () => {
      await this.base.comprobarContexto(this.contexto);
      if (
        (await this.base.meta.get('sync:acceso'))?.valor !== this.huella ||
        (await this.base.meta.get(GENERACION))?.valor !== this.generacion
      )
        return;
      await this.base.meta.delete(CLAVE);
      await this.base.meta.put({ clave: GENERACION, valor: crearId() });
    });
  }
  leer(): Promise<CopiaPanel | null> {
    return this.base.transaction('r', this.base.meta, async () => {
      await this.autorizar();
      return this.leerCopia();
    });
  }
  private async leerCopia(): Promise<CopiaPanel | null> {
    const fila = await this.base.meta.get(CLAVE);
    if (!fila) return null;
    const d: unknown = JSON.parse(fila.valor ?? 'null');
    if (
      !d ||
      typeof d !== 'object' ||
      !('huella' in d) ||
      !('generacion' in d) ||
      !('guardada_en' in d) ||
      !('resumen' in d) ||
      Object.keys(d).length !== 4 ||
      d.huella !== this.huella ||
      d.generacion !== this.generacion
    )
      throw new Error('La copia del panel ya no está disponible.');
    const resumen = panelResumenSchema.parse(d.resumen);
    await this.validar(resumen);
    return { resumen, guardada_en: fechaHoraSchema.parse(d.guardada_en) };
  }
  observar(siguiente: (c: CopiaPanel | null) => void, error: (e: unknown) => void) {
    const s = liveQuery(async () => await this.leer()).subscribe({ next: siguiente, error });
    return () => s.unsubscribe();
  }
}
