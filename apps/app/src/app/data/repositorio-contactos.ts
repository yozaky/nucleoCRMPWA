import {
  contactoCrearEntradaSchema,
  contactoActualizarEntradaSchema,
  contactoSchema,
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

export class RepositorioContactos extends RepositorioLocal<'contacto'> {
  private readonly reglas: ReglasRelacionesLocales;
  constructor(base: BaseLocal, contexto: ContextoLocal, opciones: OpcionesRepositorio = {}) {
    super(base, contexto, 'contacto', opciones);
    this.reglas = new ReglasRelacionesLocales(base, contexto);
  }
  crear(cliente_id: string, entrada: unknown) {
    const campos = contactoCrearEntradaSchema.parse(entrada);
    const id = this.generarId();
    return this.escribir(
      'crear',
      id,
      null,
      (_anterior, fecha) => ({
        entrada: jsonObjetoSchema.parse(datosJson({ ...campos, cliente_id })),
        datos: contactoSchema.parse({
          ...campos,
          cliente_id,
          id,
          empresa_id: this.contexto.empresa_id,
          version: 1,
          creado_en: fecha,
          actualizado_en: fecha,
          eliminado_en: null,
          creado_por: this.contexto.membresia_id,
          actualizado_por: this.contexto.membresia_id,
          puesto: campos.puesto ?? null,
          correo: campos.correo ?? null,
          telefono: campos.telefono ?? null,
          whatsapp: campos.whatsapp ?? null,
        }),
      }),
      this.comprobar(cliente_id),
    );
  }
  editar(id: string, entrada: unknown, revisionLocal: number) {
    const { version, ...campos } = contactoActualizarEntradaSchema.parse(entrada);
    return this.escribir(
      'actualizar',
      id,
      revisionLocal,
      (anterior, fecha) => {
        if (!anterior || anterior.version !== version) throw new ErrorEscrituraLocal();
        return {
          entrada: jsonObjetoSchema.parse(datosJson(campos)),
          datos: contactoSchema.parse({
            ...anterior,
            ...datosJson(campos),
            actualizado_en: fecha,
            actualizado_por: this.contexto.membresia_id,
          }),
        };
      },
      this.comprobarId(id),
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
      this.comprobarId(id),
    );
  }
  private comprobar(cliente_id: string) {
    return {
      verificar: () => this.reglas.autorizar(cliente_id),
      referencias: [{ entidad: 'cliente' as const, id: cliente_id }],
    };
  }
  private comprobarId(id: string) {
    return {
      verificar: async () => {
        const fila = await this.obtenerParaEscritura(id);
        await this.reglas.autorizar(fila.cliente_id);
        return [{ entidad: 'cliente' as const, id: fila.cliente_id }];
      },
    };
  }
  private async obtenerParaEscritura(id: string) {
    const fila = await this.base.entidad('contacto').get([this.contexto.empresa_id, id]);
    if (!fila) throw new ErrorEscrituraLocal();
    return contactoSchema.parse(fila.datos);
  }
}
