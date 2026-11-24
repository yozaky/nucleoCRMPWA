import { PedidosLocales } from './pedidos-locales.js';
import { NotasVentaLocales } from './notas-venta-locales.js';
import { liveQuery } from 'dexie';
import { compararImportes, ESQUEMAS_ENTIDAD, type DatosEntidad } from 'shared';
import type { AccesoService } from '../core/acceso.service.js';
import type { AmbitoDatosSesion, DatosSesion } from './datos-sesion.js';
import { FichaClientes } from './ficha-cliente.js';
import { diaEnZona } from './crm-fechas.js';
import { CotizacionesLocales } from './cotizaciones-locales.js';
import { TEXTOS_INTERFAZ } from '../core/textos-interfaz.js';

export type EntidadCrm =
  'nota' | 'actividad' | 'tarea' | 'oportunidad' | 'pipeline_etapa' | 'plantilla_mensaje';
export interface FiltroCrm {
  orden?: 'titulo' | 'vence_en' | 'prioridad' | 'recordar_en';
  descendente?: boolean;
  tareas?: 'hoy' | 'vencidas' | 'mias';
  ahora?: string;
  ordenOportunidades?: 'titulo' | 'monto_estimado' | 'cierre_estimado';
}
export interface PaginaCrm<T> {
  disponible: boolean;
  filas: T[];
  siguiente: string | null;
  pendientes: string[];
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
    cliente: string | null,
    desde: string | null = null,
    filtro: FiltroCrm = {},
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
      if (
        entidad === 'tarea' &&
        !this.acceso.permite({ permiso: 'crm.tareas', capacidad: 'crm_avanzado', consulta: true })
      )
        throw new Error('Las tareas están disponibles desde el plan Inicio.');
      if (!this.acceso.permite({ capacidad: 'crm', consulta: true }))
        throw new Error('El CRM no está disponible.');
      if (
        entidad === 'plantilla_mensaje' &&
        !this.acceso.permite({
          permiso: 'clientes.editar',
          capacidad: 'crm_avanzado',
          consulta: true,
        })
      )
        throw new Error('Las plantillas están disponibles desde el plan Inicio.');
      if (
        (entidad === 'oportunidad' || entidad === 'pipeline_etapa') &&
        !this.acceso.permite({
          permiso: 'crm.oportunidades',
          capacidad: 'crm_avanzado',
          consulta: true,
        })
      )
        throw new Error(TEXTOS_INTERFAZ.oportunidades.planNoDisponible);
      if (cliente) {
        const padre = await new FichaClientes(this.datos, this.acceso).cargar(cliente);
        if (!padre || !('ciclo' in padre.datos))
          throw new Error('El cliente ya no está disponible.');
      } else if (entidad === 'nota' || entidad === 'actividad')
        throw new Error('Elige un cliente.');
      const empresa = this.ambito.contexto.empresa_id;
      const habilitadas: unknown = JSON.parse(
        (await base.meta.get('sync:entidades'))?.valor ?? '[]',
      );
      if (!Array.isArray(habilitadas) || !habilitadas.includes(entidad))
        return { filas: [], siguiente: null, disponible: false, pendientes: [] };
      const filas = await base
        .entidad(entidad)
        .where('empresa_id')
        .equals(empresa)
        .filter(
          (f) =>
            !f.eliminado_en &&
            (entidad === 'pipeline_etapa' ||
              entidad === 'plantilla_mensaje' ||
              ('cliente_id' in f.datos && (!cliente || f.datos.cliente_id === cliente))) &&
            (entidad !== 'nota' || !desde || f.id > desde),
        )
        .toArray();
      const visibles: DatosEntidad<T>[] = [];
      const zona = (await base.meta.get('empresa:zona_horaria'))?.valor ?? 'UTC';
      const hoy = diaEnZona(filtro.ahora ?? new Date().toISOString(), zona);
      for (const f of filas) {
        const d = ESQUEMAS_ENTIDAD[entidad].parse(f.datos) as DatosEntidad<T>;
        if (d.empresa_id !== empresa || d.id !== f.id)
          throw new Error('No se pudo comprobar el registro.');
        if ('canal' in d && (!d.activa || d.canal !== 'whatsapp')) continue;
        if ('etapa_id' in d) {
          if (perfil.membresia.rol === 'vendedor' && d.responsable_id !== perfil.membresia.id)
            continue;
          const padre = await new FichaClientes(this.datos, this.acceso).cargar(d.cliente_id);
          if (!padre || !('ciclo' in padre.datos)) continue;
        }
        if ('asignada_a' in d) {
          if (
            (perfil.membresia.rol === 'vendedor' || filtro.tareas === 'mias') &&
            d.asignada_a !== perfil.membresia.id
          )
            continue;
          if (d.estado !== 'pendiente') continue;
          if (filtro.tareas === 'hoy' && (!d.vence_en || diaEnZona(d.vence_en, zona) !== hoy))
            continue;
          if (filtro.tareas === 'vencidas' && (!d.vence_en || diaEnZona(d.vence_en, zona) >= hoy))
            continue;
          if (d.cliente_id) {
            const padre = await new FichaClientes(this.datos, this.acceso).cargar(d.cliente_id);
            if (!padre || !('ciclo' in padre.datos)) continue;
          }
          if (d.oportunidad_id) {
            const o = await base.entidad('oportunidad').get([empresa, d.oportunidad_id]);
            if (
              !o ||
              o.eliminado_en ||
              (perfil.membresia.rol === 'vendedor' &&
                o.datos.responsable_id !== perfil.membresia.id)
            )
              continue;
          }
        }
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
        if ('tipo' in d && d.tipo === 'documento') {
          if (!this.acceso.permite({ capacidad: 'ventas', permiso: 'ventas.ver', consulta: true }))
            continue;
          if (
            perfil.permisos.find((p) => p.clave === 'ventas.ver')?.alcance === 'propios' &&
            d.autor_id !== perfil.membresia.id
          ) {
            let cabecera: { cliente_id: string; vendedor_id: string | null } | null = null;
            if (d.autor_id === null && d.ref_id) {
              if (d.ref_tipo === 'cotizacion')
                cabecera =
                  (await new CotizacionesLocales(this.datos, this.acceso).cargar(d.ref_id))?.detalle
                    .cotizacion ?? null;
              if (d.ref_tipo === 'pedido')
                cabecera =
                  (await new PedidosLocales(this.datos, this.acceso).cargar(d.ref_id))?.detalle
                    .pedido ?? null;
              if (d.ref_tipo === 'nota_venta')
                cabecera =
                  (await new NotasVentaLocales(this.datos, this.acceso).cargar(d.ref_id))?.detalle
                    .nota_venta ?? null;
            }
            if (
              !cabecera ||
              cabecera.cliente_id !== d.cliente_id ||
              cabecera.vendedor_id !== perfil.membresia.id
            )
              continue;
          }
        }
        visibles.push(d);
      }
      visibles.sort((a, b) => {
        if ('orden' in a && 'orden' in b) return a.orden - b.orden || a.id.localeCompare(b.id);
        if ('etapa_id' in a && 'etapa_id' in b && filtro.ordenOportunidades) {
          const campo = filtro.ordenOportunidades;
          const comparar =
            campo === 'monto_estimado'
              ? compararImportes(a.monto_estimado ?? '0', b.monto_estimado ?? '0')
              : String(a[campo] ?? '').localeCompare(String(b[campo] ?? ''), 'es-MX');
          return (comparar || a.id.localeCompare(b.id)) * (filtro.descendente ? -1 : 1);
        }
        if ('asignada_a' in a && 'asignada_a' in b && filtro.orden) {
          const campo = filtro.orden;
          const comparar =
            campo === 'prioridad'
              ? ['baja', 'media', 'alta'].indexOf(a.prioridad) -
                ['baja', 'media', 'alta'].indexOf(b.prioridad)
              : String(a[campo] ?? '').localeCompare(String(b[campo] ?? ''), 'es-MX');
          return (comparar || a.id.localeCompare(b.id)) * (filtro.descendente ? -1 : 1);
        }
        if ('ocurrio_en' in a && 'ocurrio_en' in b)
          return a.ocurrio_en.localeCompare(b.ocurrio_en) || a.id.localeCompare(b.id);
        return a.id.localeCompare(b.id);
      });
      const pagina =
        entidad !== 'nota' && desde
          ? visibles.slice(visibles.findIndex((f) => f.id === desde) + 1)
          : visibles;
      if (!this.datos.vigente(this.ambito)) throw new Error('El acceso cambió.');
      return {
        disponible: true,
        filas: pagina.slice(0, 50),
        siguiente: pagina.length > 50 ? pagina[49]!.id : null,
        pendientes: filas
          .filter(
            (f) => f.estado_sync === 'pendiente' && pagina.slice(0, 50).some((d) => d.id === f.id),
          )
          .map((f) => f.id),
      };
    });
  }
  observar<T extends EntidadCrm>(
    entidad: T,
    cliente: string | null,
    desde: string | null,
    siguiente: (p: PaginaCrm<DatosEntidad<T>>) => void,
    error: () => void,
    filtro: FiltroCrm = {},
  ) {
    const sub = liveQuery(() => this.listar(entidad, cliente, desde, filtro)).subscribe({
      next: siguiente,
      error,
    });
    return () => sub.unsubscribe();
  }
  async catalogos(busqueda: string) {
    const base = this.datos.base;
    return base.transaction('r', base.tables, async () => {
      const etapas = await this.listar('pipeline_etapa', null);
      const normalizar = (v: string) =>
        v.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-MX');
      const filas = await base
        .entidad('cliente')
        .where('empresa_id')
        .equals(this.ambito.contexto.empresa_id)
        .filter(
          (f) =>
            !f.eliminado_en && normalizar(f.datos.nombre).includes(normalizar(busqueda.trim())),
        )
        .toArray();
      const clientes: { id: string; nombre: string }[] = [];
      for (const f of filas) {
        const c = await new FichaClientes(this.datos, this.acceso).cargar(f.id);
        if (c && 'ciclo' in c.datos) clientes.push({ id: c.datos.id, nombre: c.datos.nombre });
      }
      clientes.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-MX'));
      return { etapas: etapas.filas, clientes: clientes.slice(0, 50), mas: clientes.length > 50 };
    });
  }
  observarCatalogos(
    busqueda: string,
    siguiente: (p: Awaited<ReturnType<CrmLocal['catalogos']>>) => void,
    error: () => void,
  ) {
    const sub = liveQuery(() => this.catalogos(busqueda)).subscribe({ next: siguiente, error });
    return () => sub.unsubscribe();
  }
}
