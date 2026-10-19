import { Dexie, liveQuery } from 'dexie';
import { compararImportes, type Cliente } from 'shared';
import { BaseLocal } from './base-local.js';
import type { ContextoLocal, RegistroLectura } from './modelos-locales.js';

export type OrdenClientes = 'nombre-asc' | 'nombre-desc' | 'saldo-asc' | 'saldo-desc';
export interface ClienteLista {
  readonly id: string;
  readonly nombre: string;
  readonly telefono: string | null;
  readonly saldo: string;
  readonly ciclo: Cliente['ciclo'] | null;
  readonly pendiente: boolean;
  readonly responsable_id: string | null;
}
export interface ConsultaClientes {
  readonly busqueda: string;
  readonly ciclo: Cliente['ciclo'] | '';
  readonly orden: OrdenClientes;
  readonly despues: ClienteLista | null;
}
export interface PaginaClientes {
  readonly filas: readonly ClienteLista[];
  readonly total: number;
  readonly siguiente: ClienteLista | null;
}
const nombres = new Intl.Collator('es-MX', { sensitivity: 'base', numeric: true });
function normalizar(valor: string): string {
  return valor.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-MX');
}
function resumir(fila: RegistroLectura<'cliente'>): ClienteLista {
  return {
    id: fila.id,
    nombre: fila.datos.nombre,
    telefono: fila.datos.telefono,
    saldo: fila.datos.saldo_cache,
    ciclo: 'ciclo' in fila.datos ? fila.datos.ciclo : null,
    pendiente: fila.estado_sync === 'pendiente',
    responsable_id: 'responsable_id' in fila.datos ? fila.datos.responsable_id : null,
  };
}

/** Lee toda la colección local con cursor; solo conserva las 51 filas de la página. */
export class ListaClientes {
  private readonly contexto: ContextoLocal;
  constructor(
    private readonly base: BaseLocal,
    contexto: ContextoLocal,
    private readonly vigente: () => boolean = () => true,
  ) {
    this.contexto = Object.freeze({ ...contexto });
  }

  async listar(consulta: ConsultaClientes): Promise<PaginaClientes> {
    const buscar = normalizar(consulta.busqueda.trim()).split(/\s+/u).filter(Boolean);
    const comparar = (a: ClienteLista, b: ClienteLista): number => {
      const valor = consulta.orden.startsWith('saldo')
        ? compararImportes(a.saldo, b.saldo)
        : nombres.compare(a.nombre, b.nombre);
      return (consulta.orden.endsWith('desc') ? -valor : valor) || a.id.localeCompare(b.id);
    };
    return this.base.transaction('r', this.base.meta, this.base.entidad('cliente'), async () => {
      await this.base.comprobarContexto(this.contexto);
      if (!this.vigente()) throw new Error('El acceso a los clientes cambió.');
      const filas: ClienteLista[] = [];
      let total = 0;
      await this.base
        .entidad('cliente')
        .where('[empresa_id+id]')
        .between([this.contexto.empresa_id, Dexie.minKey], [this.contexto.empresa_id, Dexie.maxKey])
        .each((registro) => {
          if (
            registro.eliminado_en !== null ||
            ('bloqueado_en' in registro.datos && registro.datos.bloqueado_en !== null) ||
            ('anonimizado_en' in registro.datos && registro.datos.anonimizado_en !== null)
          )
            return;
          const fila = resumir(registro);
          if (consulta.ciclo && fila.ciclo !== consulta.ciclo) return;
          const texto = normalizar(`${fila.nombre} ${fila.telefono ?? ''}`);
          const digitos = (fila.telefono ?? '').replace(/\D/gu, '');
          if (
            !buscar.every(
              (parte) =>
                texto.includes(parte) ||
                (/^[\d()+.-]+$/u.test(parte) &&
                  /\d/u.test(parte) &&
                  digitos.includes(parte.replace(/\D/gu, ''))),
            )
          )
            return;
          total++;
          if (consulta.despues && comparar(fila, consulta.despues) <= 0) return;
          const posicion = filas.findIndex((otra) => comparar(fila, otra) < 0);
          filas.splice(posicion < 0 ? filas.length : posicion, 0, fila);
          if (filas.length > 51) filas.pop();
        });
      if (!this.vigente()) throw new Error('El acceso a los clientes cambió.');
      return {
        filas: filas.slice(0, 50),
        total,
        siguiente: filas.length > 50 ? (filas[49] ?? null) : null,
      };
    });
  }

  observar(
    consulta: ConsultaClientes,
    siguiente: (pagina: PaginaClientes) => void,
    error: () => void,
  ) {
    const parametros = structuredClone(consulta);
    const sub = liveQuery(() => this.listar(parametros)).subscribe({ next: siguiente, error });
    return () => sub.unsubscribe();
  }
}
