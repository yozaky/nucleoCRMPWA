import {
  oportunidadCrearEntradaSchema,
  oportunidadActualizarEntradaSchema,
  oportunidadMoverSchema,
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
  editar(id: string, entrada: unknown, revision: number) {
    const { version, ...e } = oportunidadActualizarEntradaSchema.parse(entrada);
    return this.escribir(
      'actualizar',
      id,
      revision,
      (anterior, fecha) => {
        if (!anterior || anterior.version !== version) throw new ErrorEscrituraLocal();
        return {
          entrada: jsonObjetoSchema.parse(datosJson(e)),
          datos: oportunidadSchema.parse({
            ...anterior,
            ...datosJson(e),
            actualizado_en: fecha,
            actualizado_por: this.contexto.membresia_id,
          }),
        };
      },
      {
        verificar: async () => {
          const o = await this.reglas.oportunidad(id, null, 'crm.oportunidades');
          const alcance = await this.reglas.autorizar('crm.oportunidades', o.cliente_id);
          if (e.responsable_id !== undefined) this.persona(e.responsable_id, alcance);
          return this.reglas.referencias('crm.oportunidades', o.cliente_id);
        },
      },
    );
  }
  mover(id: string, entrada: unknown, revision: number) {
    const { version, ...e } = oportunidadMoverSchema.parse(entrada);
    let tipo: 'abierta' | 'ganada' | 'perdida' = 'abierta';
    return this.escribir(
      'mover',
      id,
      revision,
      (anterior, fecha) => {
        if (!anterior || anterior.version !== version) throw new ErrorEscrituraLocal();
        return {
          entrada: jsonObjetoSchema.parse({ ...e, motivo_perdida: e.motivo_perdida ?? null }),
          datos: {
            ...anterior,
            etapa_id: e.etapa_id,
            motivo_perdida: e.motivo_perdida ?? null,
            cerrada_en: tipo === 'abierta' ? null : fecha,
            actualizado_en: fecha,
            actualizado_por: this.contexto.membresia_id,
          },
        };
      },
      {
        verificar: async () => {
          const o = await this.reglas.oportunidad(id, null, 'crm.oportunidades');
          tipo = (await this.reglas.etapa(e.etapa_id)).tipo;
          if ((tipo === 'perdida') !== Boolean(e.motivo_perdida)) throw new ErrorEscrituraLocal();
          return this.reglas.referencias('crm.oportunidades', o.cliente_id);
        },
      },
    );
  }
  borrar(id: string, revision: number) {
    return this.escribir(
      'eliminar',
      id,
      revision,
      (anterior, fecha) => {
        if (!anterior) throw new ErrorEscrituraLocal();
        return {
          entrada: {},
          datos: {
            ...anterior,
            eliminado_en: fecha,
            actualizado_en: fecha,
            actualizado_por: this.contexto.membresia_id,
          },
        };
      },
      {
        verificar: async () => {
          const o = await this.reglas.oportunidad(id, null, 'crm.oportunidades');
          return this.reglas.referencias('crm.oportunidades', o.cliente_id);
        },
      },
    );
  }
}
