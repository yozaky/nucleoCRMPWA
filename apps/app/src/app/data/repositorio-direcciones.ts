import {
  direccionCrearEntradaSchema,
  direccionActualizarEntradaSchema,
  direccionSchema,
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

export class RepositorioDirecciones extends RepositorioLocal<'direccion'> {
  private readonly reglas: ReglasRelacionesLocales;
  constructor(base: BaseLocal, contexto: ContextoLocal, opciones: OpcionesRepositorio = {}) {
    super(base, contexto, 'direccion', opciones);
    this.reglas = new ReglasRelacionesLocales(base, contexto);
  }
  crear(cliente_id: string, entrada: unknown) {
    const campos = direccionCrearEntradaSchema.parse(entrada);
    const id = this.generarId();
    return this.escribir(
      'crear',
      id,
      null,
      (_anterior, fecha) => ({
        entrada: jsonObjetoSchema.parse(datosJson({ ...campos, cliente_id })),
        datos: direccionSchema.parse({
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
          num_exterior: campos.num_exterior ?? null,
          num_interior: campos.num_interior ?? null,
          colonia: campos.colonia ?? null,
          municipio: campos.municipio ?? null,
          estado: campos.estado ?? null,
          cp: campos.cp ?? null,
          referencias: campos.referencias ?? null,
        }),
      }),
      {
        verificar: () => this.reglas.autorizar(cliente_id),
        referencias: [{ entidad: 'cliente', id: cliente_id }],
      },
    );
  }
  editar(id: string, entrada: unknown, revisionLocal: number) {
    const { version, ...campos } = direccionActualizarEntradaSchema.parse(entrada);
    return this.escribir(
      'actualizar',
      id,
      revisionLocal,
      (anterior, fecha) => {
        if (!anterior || anterior.version !== version) throw new ErrorEscrituraLocal();
        return {
          entrada: jsonObjetoSchema.parse(datosJson(campos)),
          datos: direccionSchema.parse({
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
  private comprobarId(id: string) {
    return {
      verificar: async () => {
        const fila = await this.base.entidad('direccion').get([this.contexto.empresa_id, id]);
        if (!fila) throw new ErrorEscrituraLocal();
        const datos = direccionSchema.parse(fila.datos);
        await this.reglas.autorizar(datos.cliente_id);
        return [{ entidad: 'cliente' as const, id: datos.cliente_id }];
      },
    };
  }
}
