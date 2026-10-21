import { actividadCrearSchema, actividadSchema, jsonObjetoSchema, idSchema } from 'shared';
import type { BaseLocal } from './base-local.js';
import type { ContextoLocal } from './modelos-locales.js';
import { RepositorioLocal, type OpcionesRepositorio } from './repositorio-local.js';
import { ReglasCrmLocales } from './reglas-crm-locales.js';

export class RepositorioActividades extends RepositorioLocal<'actividad'> {
  constructor(base: BaseLocal, contexto: ContextoLocal, opciones: OpcionesRepositorio = {}) {
    super(base, contexto, 'actividad', opciones);
  }
  crear(cliente: string, entrada: unknown) {
    const cliente_id = idSchema.parse(cliente);
    const e = actividadCrearSchema.parse(entrada);
    const id = this.generarId();
    return this.escribir(
      'crear',
      id,
      null,
      (_anterior, fecha) => ({
        entrada: jsonObjetoSchema.parse({ ...e, cliente_id }),
        datos: actividadSchema.parse({
          ...e,
          cliente_id,
          id,
          empresa_id: this.contexto.empresa_id,
          autor_id: this.contexto.membresia_id,
          ref_tipo: null,
          ref_id: null,
          ocurrio_en: fecha,
          creado_en: fecha,
          actualizado_en: fecha,
          creado_por: this.contexto.membresia_id,
          actualizado_por: this.contexto.membresia_id,
          version: 1,
        }),
      }),
      {
        verificar: () =>
          new ReglasCrmLocales(this.base, this.contexto).referencias('clientes.editar', cliente_id),
      },
    );
  }
}
