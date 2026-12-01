import type { DestroyRef } from '@angular/core';
import { Dexie } from 'dexie';
import {
  ESQUEMAS_ENTIDAD,
  crearId,
  idSchema,
  operacionPushSchema,
  type DatosEntidad,
  type OperacionPush,
} from 'shared';
import { BaseLocal } from './base-local.js';
import { consultaLocal } from './consulta-local.js';
import type {
  ContextoLocal,
  EntidadLocal,
  RegistroLectura,
  RegistroLocal,
  OperacionLocal,
} from './modelos-locales.js';

export interface PaginaLocal {
  limite?: number;
  despues_de?: string;
}
export interface OpcionesRepositorio {
  reloj?: () => Date;
  generarId?: () => string;
}
interface CambioPreparado<T extends EntidadLocal> {
  datos: DatosEntidad<T>;
  entrada: OperacionPush['datos'];
}
export interface ReglasEscrituraLocal {
  verificar?: () => Promise<OperacionLocal['referencias'] | void>;
  referencias?: OperacionLocal['referencias'];
}
export function datosJson(datos: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(datos).filter(([, valor]) => valor !== undefined));
}
export class ErrorEscrituraLocal extends Error {
  constructor() {
    super('El registro cambió o ya fue eliminado. Vuelve a abrirlo antes de guardar.');
    this.name = 'ErrorEscrituraLocal';
  }
}

/** Lectura común. Cada módulo añade comandos explícitos con sus esquemas de entrada. */
export class RepositorioLocal<T extends EntidadLocal> {
  protected readonly reloj: () => Date;
  protected readonly generarId: () => string;
  protected readonly contexto: ContextoLocal;

  constructor(
    protected readonly base: BaseLocal,
    contexto: ContextoLocal,
    readonly entidad: T,
    opciones: OpcionesRepositorio = {},
  ) {
    this.contexto = Object.freeze({ ...contexto });
    this.reloj = opciones.reloj ?? (() => new Date());
    this.generarId = opciones.generarId ?? crearId;
  }

  async listar(pagina: PaginaLocal = {}): Promise<RegistroLectura<T>[]> {
    const limite = pagina.limite ?? 50;
    if (!Number.isInteger(limite) || limite < 1 || limite > 50)
      throw new Error('La página debe contener entre 1 y 50 registros.');
    const despues = pagina.despues_de === undefined ? undefined : idSchema.parse(pagina.despues_de);
    const tabla = this.base.entidad(this.entidad);
    return this.base.transaction('r', tabla, this.base.meta, async () => {
      await this.base.comprobarContexto(this.contexto);
      return tabla
        .where('[empresa_id+id]')
        .between(
          [this.contexto.empresa_id, despues ?? Dexie.minKey],
          [this.contexto.empresa_id, Dexie.maxKey],
          !despues,
          true,
        )
        .filter((fila) => fila.eliminado_en === null)
        .limit(limite)
        .toArray();
    });
  }

  async obtener(id: string): Promise<RegistroLectura<T> | undefined> {
    idSchema.parse(id);
    const tabla = this.base.entidad(this.entidad);
    return this.base.transaction('r', tabla, this.base.meta, async () => {
      await this.base.comprobarContexto(this.contexto);
      const fila = await tabla.get([this.contexto.empresa_id, id]);
      return fila?.eliminado_en === null ? fila : undefined;
    });
  }

  observarLista(pagina: PaginaLocal = {}, destruir?: DestroyRef) {
    const parametros = { ...pagina };
    return consultaLocal(() => this.listar(parametros), [] as RegistroLectura<T>[], destruir);
  }

  observar(id: string, destruir?: DestroyRef) {
    return consultaLocal<RegistroLectura<T> | undefined>(
      () => this.obtener(id),
      undefined,
      destruir,
    );
  }

  /** Sin red ni esperas externas: registro y operación se confirman juntos. */
  protected async escribir(
    accion: 'crear' | 'actualizar' | 'eliminar' | 'mover',
    id: string,
    revisionEsperada: number | null,
    preparar: (anterior: DatosEntidad<T> | undefined, fecha: string) => CambioPreparado<T>,
    reglas: ReglasEscrituraLocal = {},
  ): Promise<RegistroLocal<T>> {
    const tabla = this.base.entidad(this.entidad);
    idSchema.parse(id);
    return this.base.transaction('rw', this.base.tables, async () => {
      await this.base.comprobarContexto(this.contexto);
      const referencias = (await reglas.verificar?.()) ?? reglas.referencias;
      const anterior = await tabla.get([this.contexto.empresa_id, id]);
      const remoto = await this.base.remotos.get([this.contexto.empresa_id, this.entidad, id]);
      if (remoto?.accion === 'delete') throw new ErrorEscrituraLocal();
      if (
        (accion === 'crear' && anterior) ||
        (accion !== 'crear' &&
          (!anterior ||
            anterior.eliminado_en !== null ||
            anterior.revision_local !== revisionEsperada))
      )
        throw new ErrorEscrituraLocal();
      const fecha = this.reloj().toISOString();
      const validada = anterior ? ESQUEMAS_ENTIDAD[this.entidad].safeParse(anterior.datos) : null;
      if (validada && !validada.success) throw new ErrorEscrituraLocal();
      // Una lectura reducida de caja no puede convertirse en una edición de cliente completo.
      const cambio = preparar(
        validada?.success ? (validada.data as DatosEntidad<T>) : undefined,
        fecha,
      );
      // La clave del registro selecciona su esquema; TS no conserva esta correlación genérica.
      const datos = ESQUEMAS_ENTIDAD[this.entidad].parse(cambio.datos) as DatosEntidad<T>;
      if (
        datos.id !== id ||
        !('empresa_id' in datos) ||
        datos.empresa_id !== this.contexto.empresa_id
      )
        throw new ErrorEscrituraLocal();
      const revision = (anterior?.revision_local ?? 0) + 1;
      if (!Number.isSafeInteger(revision)) throw new ErrorEscrituraLocal();
      const previa = await this.base.outbox
        .where('[empresa_id+entidad+entidad_id]')
        .equals([this.contexto.empresa_id, this.entidad, id])
        .last();
      const operacion = operacionPushSchema.parse({
        op_id: this.generarId(),
        tipo: `${this.entidad}.${accion}`,
        entidad: this.entidad,
        entidad_id: id,
        base_version: anterior?.version_servidor ?? null,
        datos: cambio.entrada,
        creada_en: fecha,
      });
      const fila: RegistroLocal<T> = {
        empresa_id: this.contexto.empresa_id,
        id,
        datos,
        version_servidor: anterior?.version_servidor ?? null,
        revision_local: revision,
        estado_sync: 'pendiente',
        eliminado_en: accion === 'eliminar' ? fecha : null,
      };
      await tabla.put(fila);
      await this.base.agregarOperacion({
        ...operacion,
        empresa_id: this.contexto.empresa_id,
        revision_local: revision,
        depende_de: previa?.op_id ?? null,
        intentos: 0,
        estado: 'pendiente',
        ...(referencias ? { referencias } : {}),
      });
      return fila;
    });
  }
}
