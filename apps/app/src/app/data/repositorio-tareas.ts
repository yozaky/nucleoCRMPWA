import { tareaCrearEntradaSchema, tareaSchema, jsonObjetoSchema } from 'shared';
import type { BaseLocal } from './base-local.js';
import type { ContextoLocal } from './modelos-locales.js';
import {
  RepositorioLocal,
  ErrorEscrituraLocal,
  datosJson,
  type OpcionesRepositorio,
} from './repositorio-local.js';
import { ReglasCrmLocales } from './reglas-crm-locales.js';

/** Las tareas solo se agregan por sync; completar sigue siendo un comando REST. */
export class RepositorioTareas extends RepositorioLocal<'tarea'> {
  constructor(base: BaseLocal, contexto: ContextoLocal, opciones: OpcionesRepositorio = {}) {
    super(base, contexto, 'tarea', opciones);
  }
  crear(entrada: unknown) {
    const e = tareaCrearEntradaSchema.parse(entrada);
    const asignada_a = e.asignada_a === undefined ? this.contexto.membresia_id : e.asignada_a;
    let cliente_id = e.cliente_id ?? null;
    const oportunidad_id = e.oportunidad_id ?? null;
    const reglas = new ReglasCrmLocales(this.base, this.contexto);
    const id = this.generarId();
    return this.escribir(
      'crear',
      id,
      null,
      (_anterior, fecha) => ({
        entrada: jsonObjetoSchema.parse(datosJson({ ...e, cliente_id, asignada_a })),
        datos: tareaSchema.parse({
          ...e,
          cliente_id,
          oportunidad_id,
          asignada_a,
          descripcion: e.descripcion ?? null,
          vence_en: e.vence_en ?? null,
          recordar_en: e.recordar_en ?? null,
          id,
          empresa_id: this.contexto.empresa_id,
          estado: 'pendiente',
          completada_en: null,
          origen_tipo: 'manual',
          origen_id: null,
          creado_en: fecha,
          actualizado_en: fecha,
          creado_por: this.contexto.membresia_id,
          actualizado_por: this.contexto.membresia_id,
          eliminado_en: null,
          version: 1,
        }),
      }),
      {
        verificar: async () => {
          const alcance = await reglas.autorizar('crm.tareas', cliente_id);
          if (alcance === 'propios' && asignada_a !== this.contexto.membresia_id)
            throw new ErrorEscrituraLocal();
          const refs = await reglas.referencias('crm.tareas', cliente_id, oportunidad_id);
          cliente_id = refs.find((r) => r.entidad === 'cliente')?.id ?? null;
          return refs;
        },
      },
    );
  }
}
