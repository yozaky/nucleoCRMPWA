import { liveQuery } from 'dexie';
import type { Tarea } from 'shared';
import type { AccesoService } from '../../core/acceso.service.js';
import { diaEnZona } from '../../data/crm-fechas.js';
import { CrmLocal, type PaginaCrm } from '../../data/crm-local.js';
import type { DatosSesion } from '../../data/datos-sesion.js';

export interface EntradaAgenda {
  tarea: Tarea;
  sinEnviar: boolean;
}

export interface AgendaTareas {
  zona: string;
  porDia: ReadonlyMap<string, readonly EntradaAgenda[]>;
  sinFecha: readonly EntradaAgenda[];
}

export async function cargarAgenda(
  listar: (cursor: string | null) => Promise<PaginaCrm<Tarea>>,
  zona: string,
): Promise<AgendaTareas | null> {
  const porDia = new Map<string, EntradaAgenda[]>();
  const sinFecha: EntradaAgenda[] = [];
  const cursores = new Set<string>();
  let cursor: string | null = null;
  do {
    const pagina = await listar(cursor);
    if (!pagina.disponible) return null;
    const pendientes = new Set(pagina.pendientes);
    for (const tarea of pagina.filas) {
      const entrada = { tarea, sinEnviar: pendientes.has(tarea.id) };
      if (!tarea.vence_en) {
        sinFecha.push(entrada);
        continue;
      }
      const dia = diaEnZona(tarea.vence_en, zona);
      const entradas = porDia.get(dia) ?? [];
      entradas.push(entrada);
      porDia.set(dia, entradas);
    }
    cursor = pagina.siguiente;
    if (cursor) {
      if (cursores.has(cursor)) throw new Error('No se pudo recorrer la agenda.');
      cursores.add(cursor);
    }
  } while (cursor);
  return { zona, porDia, sinFecha };
}

export function observarAgenda(datos: DatosSesion, acceso: AccesoService) {
  const crm = new CrmLocal(datos, acceso);
  const ambito = datos.actual();
  // Una sola lectura evita que cambios de orden entre páginas omitan o dupliquen tareas.
  return liveQuery(() =>
    datos.base.transaction('r', datos.base.tables, async () => {
      if (!ambito || !datos.vigente(ambito)) return null;
      const zona = (await datos.base.meta.get('empresa:zona_horaria'))?.valor ?? 'UTC';
      const agenda = await cargarAgenda(
        (cursor) => crm.listar('tarea', null, cursor, { orden: 'vence_en' }),
        zona,
      );
      return datos.vigente(ambito) ? agenda : null;
    }),
  );
}

export function fechaCivil(dia: string) {
  return new Date(dia + 'T00:00:00Z');
}

export function desplazarDias(dia: string, cantidad: number) {
  const fecha = fechaCivil(dia);
  fecha.setUTCDate(fecha.getUTCDate() + cantidad);
  return fecha.toISOString().slice(0, 10);
}

export function desplazarMes(dia: string, cantidad: number) {
  const fecha = fechaCivil(dia);
  const numero = fecha.getUTCDate();
  fecha.setUTCDate(1);
  fecha.setUTCMonth(fecha.getUTCMonth() + cantidad + 1, 0);
  fecha.setUTCDate(Math.min(numero, fecha.getUTCDate()));
  return fecha.toISOString().slice(0, 10);
}

export function semanaDesdeLunes(dia: string) {
  return (fechaCivil(dia).getUTCDay() + 6) % 7;
}
