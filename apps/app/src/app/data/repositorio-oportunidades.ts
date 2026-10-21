import {
  oportunidadCrearEntradaSchema,
  oportunidadSchema,
  jsonObjetoSchema,
  type Oportunidad,
} from 'shared';
import type { BaseLocal } from './base-local.js';
import type { ContextoLocal } from './modelos-locales.js';
import {
  RepositorioLocal,
  ErrorEscrituraLocal,
  datosJson,
  type OpcionesRepositorio,
} from './repositorio-local.js';
import { ReglasCrmLocales } from './reglas-crm-locales.js';

export class RepositorioOportunidades extends RepositorioLocal<'oportunidad'> {
  protected readonly reglas = new ReglasCrmLocales(this.base, this.contexto);
  constructor(base: BaseLocal, contexto: ContextoLocal, opciones: OpcionesRepositorio = {}) {
    super(base, contexto, 'oportunidad', opciones);
  }
  crear(entrada: unknown) {
    const e = oportunidadCrearEntradaSchema.parse(entrada);
    const responsable_id =
      e.responsable_id === undefined ? this.contexto.membresia_id : e.responsable_id;
    const id = this.generarId();
    return this.escribir(
      'crear',
      id,
      null,
      (_anterior, fecha) => ({
        entrada: jsonObjetoSchema.parse(datosJson({ ...e, responsable_id })),
        datos: oportunidadSchema.parse({
          ...e,
          id,
          empresa_id: this.contexto.empresa_id,
          responsable_id,
          monto_estimado: e.monto_estimado ?? null,
          cierre_estimado: e.cierre_estimado ?? null,
          motivo_perdida: null,
          cerrada_en: null,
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
          const alcance = await this.reglas.autorizar('crm.oportunidades', e.cliente_id);
          this.persona(responsable_id, alcance);
          if ((await this.reglas.etapa(e.etapa_id)).tipo !== 'abierta')
            throw new ErrorEscrituraLocal();
          return this.reglas.referencias('crm.oportunidades', e.cliente_id);
        },
      },
    );
  }
  protected persona(id: Oportunidad['responsable_id'], alcance: 'todos' | 'propios') {
    if (alcance === 'propios' && id !== this.contexto.membresia_id) throw new ErrorEscrituraLocal();
  }
}
