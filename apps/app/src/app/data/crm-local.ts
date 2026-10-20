import { liveQuery } from 'dexie';
import { ESQUEMAS_ENTIDAD, type DatosEntidad } from 'shared';
import type { AccesoService } from '../core/acceso.service.js';
import type { AmbitoDatosSesion, DatosSesion } from './datos-sesion.js';
import { FichaClientes } from './ficha-cliente.js';

export type EntidadCrm = 'nota' | 'actividad';
export interface PaginaCrm<T> {
  disponible: boolean;
  filas: T[];
  siguiente: string | null;
}
/** Lectura reactiva de copias locales; comprueba sesión y padre dentro de la misma transacción. */
export class CrmLocal {
  private readonly ambito: AmbitoDatosSesion;
  constructor(
    private readonly datos: DatosSesion,
    private readonly acceso: AccesoService,
  ) {
    const ambito = datos.actual();
    if (!ambito) throw new Error('Vuelve a iniciar sesión.');
    this.ambito = ambito;
  }
  async listar<T extends EntidadCrm>(
    entidad: T,
    cliente: string,
    desde: string | null = null,
  ): Promise<PaginaCrm<DatosEntidad<T>>> {
    const base = this.datos.base;
    return base.transaction('r', base.tables, async () => {
      const perfil = this.acceso.sesion()?.perfil ?? this.acceso.local();
      if (
        !this.datos.vigente(this.ambito) ||
        !perfil ||
        perfil.membresia.id !== this.ambito.contexto.membresia_id ||
        perfil.empresa.id !== this.ambito.contexto.empresa_id
      )
        throw new Error('El acceso cambió. Vuelve a abrir la pantalla.');
      const padre = await new FichaClientes(this.datos, this.acceso).cargar(cliente);
      if (!padre || !('ciclo' in padre.datos)) throw new Error('El cliente ya no está disponible.');
      const empresa = this.ambito.contexto.empresa_id;
      const habilitadas: unknown = JSON.parse(
        (await base.meta.get('sync:entidades'))?.valor ?? '[]',
      );
      if (!Array.isArray(habilitadas) || !habilitadas.includes(entidad))
        return { filas: [], siguiente: null, disponible: false };
      const filas = await base
        .entidad(entidad)
        .where('empresa_id')
        .equals(empresa)
        .filter(
          (f) =>
            !f.eliminado_en &&
            'cliente_id' in f.datos &&
            f.datos.cliente_id === cliente &&
            (entidad === 'actividad' || !desde || f.id > desde),
        )
        .toArray();
      const visibles: DatosEntidad<T>[] = [];
      for (const f of filas) {
        const d = ESQUEMAS_ENTIDAD[entidad].parse(f.datos) as DatosEntidad<T>;
        if (d.empresa_id !== empresa || d.id !== f.id)
          throw new Error('No se pudo comprobar el registro.');
        if ('tipo' in d && d.tipo === 'cambio_etapa') {
          if (
            !this.acceso.permite({
              capacidad: 'crm_avanzado',
              permiso: 'crm.oportunidades',
              consulta: true,
            })
          )
            continue;
          const o = d.ref_id ? await base.entidad('oportunidad').get([empresa, d.ref_id]) : null;
          if (
            !o ||
            o.eliminado_en ||
            (perfil.membresia.rol === 'vendedor' && o.datos.responsable_id !== perfil.membresia.id)
          )
            continue;
        }
        if (
          'tipo' in d &&
          d.tipo === 'documento' &&
          (!this.acceso.permite({ capacidad: 'ventas', permiso: 'ventas.ver', consulta: true }) ||
            (perfil.permisos.find((p) => p.clave === 'ventas.ver')?.alcance === 'propios' &&
              d.autor_id !== perfil.membresia.id))
        )
          continue;
        visibles.push(d);
      }
      visibles.sort((a, b) => {
        if ('ocurrio_en' in a && 'ocurrio_en' in b)
          return a.ocurrio_en.localeCompare(b.ocurrio_en) || a.id.localeCompare(b.id);
        return a.id.localeCompare(b.id);
      });
      const pagina =
        entidad === 'actividad' && desde
          ? visibles.slice(visibles.findIndex((f) => f.id === desde) + 1)
          : visibles;
      if (!this.datos.vigente(this.ambito)) throw new Error('El acceso cambió.');
      return {
        disponible: true,
        filas: pagina.slice(0, 50),
        siguiente: pagina.length > 50 ? pagina[49]!.id : null,
      };
    });
  }
  observar<T extends EntidadCrm>(
    entidad: T,
    cliente: string,
    desde: string | null,
    siguiente: (p: PaginaCrm<DatosEntidad<T>>) => void,
    error: () => void,
  ) {
    const sub = liveQuery(() => this.listar(entidad, cliente, desde)).subscribe({
      next: siguiente,
      error,
    });
    return () => sub.unsubscribe();
  }
}
