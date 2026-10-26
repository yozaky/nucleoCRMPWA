import { liveQuery } from 'dexie';
import {
  crearId,
  fechaHoraSchema,
  idSchema,
  avisoBandejaSchema,
  avisosListaSchema,
  type AvisosLista,
} from 'shared';
import type { BaseLocal } from './base-local.js';
import type { ContextoLocal } from './modelos-locales.js';
import type { DatosSesion, AmbitoDatosSesion } from './datos-sesion.js';
import { leerSesionGuardada } from './lectura-sesion.js';
export type EstadoAvisos = 'todas' | 'no_leidas';
export interface CopiaAvisos {
  lista: AvisosLista;
  guardada_en: string;
}
const GENERACION = 'avisos:generacion',
  PAGINAS = 'avisos:pagina:',
  SOLICITUDES = 'avisos:solicitud:';
export class AvisosGuardados {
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
      if (!huella || !datos.vigente(ambito))
        throw new Error('No hay acceso local a notificaciones.');
      let gen = (await datos.base.meta.get(GENERACION))?.valor;
      if (!gen) {
        gen = crearId();
        await datos.base.meta.put({ clave: GENERACION, valor: gen });
      }
      const c = new AvisosGuardados(datos.base, ambito.contexto, huella, gen);
      await c.autorizar();
      return c;
    });
    if (!datos.vigente(ambito)) throw new Error('La sesión cambió.');
    return cache;
  }
  private async autorizar() {
    await this.base.comprobarContexto(this.contexto);
    const s = leerSesionGuardada((await this.base.meta.get('sesion:lectura'))?.valor);
    if (
      !s ||
      s.epoca !== this.contexto.epoca ||
      s.huella !== this.huella ||
      s.lectura.usuario.id !== this.contexto.usuario_id ||
      s.lectura.empresa.id !== this.contexto.empresa_id ||
      s.lectura.membresia.id !== this.contexto.membresia_id ||
      s.lectura.modo === 'exportacion' ||
      (await this.base.meta.get('sync:acceso'))?.valor !== this.huella ||
      (await this.base.meta.get(GENERACION))?.valor !== this.generacion
    )
      throw new Error('La copia de notificaciones ya no está disponible.');
  }
  private clave(estado: EstadoAvisos, cursor: string | null) {
    if (!['todas', 'no_leidas'].includes(estado)) throw new Error('Filtro inválido.');
    return estado + ':' + (cursor === null ? 'recientes' : idSchema.parse(cursor));
  }
  iniciar(estado: EstadoAvisos, cursor: string | null) {
    const clave = this.clave(estado, cursor),
      ticket = crearId();
    return this.base.transaction('rw', this.base.meta, async () => {
      await this.autorizar();
      await this.base.meta.put({ clave: SOLICITUDES + clave, valor: ticket });
      return ticket;
    });
  }
  guardar(estado: EstadoAvisos, cursor: string | null, entrada: unknown, ticket: string) {
    const clave = this.clave(estado, cursor),
      lista = avisosListaSchema.parse(entrada);
    return this.base.transaction('rw', this.base.meta, async () => {
      await this.autorizar();
      if ((await this.base.meta.get(SOLICITUDES + clave))?.valor !== ticket) return false;
      await this.base.meta.put({
        clave: PAGINAS + clave,
        valor: JSON.stringify({
          huella: this.huella,
          generacion: this.generacion,
          guardada_en: new Date().toISOString(),
          lista,
        }),
      });
      const paginas = await this.base.meta.filter((m) => m.clave.startsWith(PAGINAS)).toArray();
      const otras = paginas
        .filter((p) => p.clave !== PAGINAS + clave)
        .sort((a, b) => a.clave.localeCompare(b.clave));
      for (const p of otras.slice(0, Math.max(0, paginas.length - 10))) {
        await this.base.meta.delete(p.clave);
        await this.base.meta.delete(SOLICITUDES + p.clave.slice(PAGINAS.length));
      }
      return true;
    });
  }
  adoptarLectura(entrada: unknown) {
    const aviso = avisoBandejaSchema.parse(entrada);
    if (!aviso.leida_en) throw new Error('El servidor no confirmó la lectura.');
    return this.base.transaction('rw', this.base.meta, async () => {
      await this.autorizar();
      // Invalida consultas anteriores al acuse para que no restauren el estado no leído.
      await this.base.meta.filter((m) => m.clave.startsWith(SOLICITUDES)).delete();
      const paginas = await this.base.meta.filter((m) => m.clave.startsWith(PAGINAS)).toArray();
      for (const p of paginas) {
        let copia: CopiaAvisos;
        try {
          copia = this.decodificar(p.valor);
        } catch {
          await this.base.meta.delete(p.clave);
          continue;
        }
        const noLeidas = p.clave.startsWith(PAGINAS + 'no_leidas:');
        const datos = copia.lista.datos
          .map((a) => (a.id === aviso.id && a.version <= aviso.version ? aviso : a))
          .filter((a) => !noLeidas || !a.leida_en);
        await this.base.meta.put({
          clave: p.clave,
          valor: JSON.stringify({
            huella: this.huella,
            generacion: this.generacion,
            ...copia,
            lista: { ...copia.lista, datos },
          }),
        });
      }
    });
  }
  leer(estado: EstadoAvisos, cursor: string | null): Promise<CopiaAvisos | null> {
    const clave = this.clave(estado, cursor);
    return this.base.transaction('r', this.base.meta, async () => {
      await this.autorizar();
      const fila = await this.base.meta.get(PAGINAS + clave);
      return fila ? this.decodificar(fila.valor) : null;
    });
  }
  private decodificar(valor: string | null | undefined): CopiaAvisos {
    const d: unknown = JSON.parse(valor ?? 'null');
    if (
      !d ||
      typeof d !== 'object' ||
      !('huella' in d) ||
      !('generacion' in d) ||
      !('guardada_en' in d) ||
      !('lista' in d) ||
      Object.keys(d).length !== 4 ||
      d.huella !== this.huella ||
      d.generacion !== this.generacion
    )
      throw new Error('La copia de notificaciones cambió.');
    return {
      lista: avisosListaSchema.parse(d.lista),
      guardada_en: fechaHoraSchema.parse(d.guardada_en),
    };
  }
  retirar() {
    return this.base.transaction('rw', this.base.meta, async () => {
      await this.base.comprobarContexto(this.contexto);
      if (
        (await this.base.meta.get('sync:acceso'))?.valor !== this.huella ||
        (await this.base.meta.get(GENERACION))?.valor !== this.generacion
      )
        return;
      await this.base.meta.filter((m) => m.clave.startsWith('avisos:')).delete();
      await this.base.meta.put({ clave: GENERACION, valor: crearId() });
    });
  }
  observar(
    estado: EstadoAvisos,
    cursor: string | null,
    siguiente: (c: CopiaAvisos | null) => void,
    error: (e: unknown) => void,
  ) {
    const s = liveQuery(() => this.leer(estado, cursor)).subscribe({ next: siguiente, error });
    return () => s.unsubscribe();
  }
}
