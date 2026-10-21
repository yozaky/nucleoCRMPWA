import { notaCrearSchema, notaSchema, jsonObjetoSchema } from 'shared';
import { RepositorioLocal, datosJson } from './repositorio-local.js';
import { ReglasCrmLocales } from './reglas-crm-locales.js';
import type { BaseLocal } from './base-local.js';
import type { ContextoLocal } from './modelos-locales.js';
import type { OpcionesRepositorio } from './repositorio-local.js';

export class RepositorioNotas extends RepositorioLocal<'nota'> {
  constructor(base: BaseLocal, contexto: ContextoLocal, opciones: OpcionesRepositorio = {}) {
    super(base, contexto, 'nota', opciones);
  }
  crear(entrada: unknown) {
    const campos = notaCrearSchema.parse(entrada);
    const id = this.generarId();
    return this.escribir(
      'crear',
      id,
      null,
      (_anterior, fecha) => ({
        entrada: jsonObjetoSchema.parse(datosJson(campos)),
        datos: notaSchema.parse({
          ...campos,
          id,
          empresa_id: this.contexto.empresa_id,
          oportunidad_id: campos.oportunidad_id ?? null,
          autor_id: this.contexto.membresia_id,
          creado_en: fecha,
          actualizado_en: fecha,
          eliminado_en: null,
          version: 1,
          creado_por: this.contexto.membresia_id,
          actualizado_por: this.contexto.membresia_id,
        }),
      }),
      {
        verificar: () =>
          new ReglasCrmLocales(this.base, this.contexto).referencias(
            'clientes.editar',
            campos.cliente_id,
            campos.oportunidad_id,
          ),
      },
    );
  }
}
