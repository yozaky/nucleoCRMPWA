import {
  etiquetaCrearSchema,
  etiquetaActualizarEntradaSchema,
  etiquetaSchema,
  jsonObjetoSchema,
} from 'shared';
import { BaseLocal } from './base-local.js';
import type { ContextoLocal } from './modelos-locales.js';
import {
  RepositorioLocal,
  ErrorEscrituraLocal,
  datosJson,
  type OpcionesRepositorio,
} from './repositorio-local.js';
import { ReglasRelacionesLocales } from './reglas-relaciones-locales.js';

export class RepositorioEtiquetas extends RepositorioLocal<'etiqueta'> {
  private readonly reglas: ReglasRelacionesLocales;
  constructor(base: BaseLocal, contexto: ContextoLocal, opciones: OpcionesRepositorio = {}) {
    super(base, contexto, 'etiqueta', opciones);
    this.reglas = new ReglasRelacionesLocales(base, contexto);
  }
  crear(entrada: unknown) {
    const campos = etiquetaCrearSchema.parse(entrada);
    const id = this.generarId();
    return this.escribir(
      'crear',
      id,
      null,
      (_anterior, fecha) => ({
        entrada: jsonObjetoSchema.parse(datosJson(campos)),
        datos: etiquetaSchema.parse({
          ...campos,
          color: campos.color ?? null,
          id,
          empresa_id: this.contexto.empresa_id,
          version: 1,
          creado_en: fecha,
          actualizado_en: fecha,
          eliminado_en: null,
          creado_por: this.contexto.membresia_id,
          actualizado_por: this.contexto.membresia_id,
        }),
      }),
      { verificar: () => this.reglas.autorizar() },
    );
  }
  editar(id: string, entrada: unknown, revisionLocal: number) {
    const { version, ...campos } = etiquetaActualizarEntradaSchema.parse(entrada);
    return this.escribir(
      'actualizar',
      id,
      revisionLocal,
      (anterior, fecha) => {
        if (!anterior || anterior.version !== version) throw new ErrorEscrituraLocal();
        return {
          entrada: jsonObjetoSchema.parse(datosJson(campos)),
          datos: etiquetaSchema.parse({
            ...anterior,
            ...datosJson(campos),
            actualizado_en: fecha,
            actualizado_por: this.contexto.membresia_id,
          }),
        };
      },
      { verificar: () => this.reglas.autorizar() },
    );
  }
  borrar(id: string, revisionLocal: number) {
    return this.escribir(
      'eliminar',
      id,
      revisionLocal,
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
      { verificar: () => this.reglas.autorizar() },
    );
  }
}
