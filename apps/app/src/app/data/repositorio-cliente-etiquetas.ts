import {
  clienteEtiquetaSchema,
  clienteEtiquetaSyncAsignarSchema,
  etiquetaSchema,
  idSchema,
  versionSchema,
  operacionPushSchema,
  type ClienteEtiqueta,
} from 'shared';
import { BaseLocal } from './base-local.js';
import type { ContextoLocal, OperacionLocal, RegistroLocal } from './modelos-locales.js';
import {
  RepositorioLocal,
  ErrorEscrituraLocal,
  type OpcionesRepositorio,
} from './repositorio-local.js';
import { ReglasRelacionesLocales } from './reglas-relaciones-locales.js';

export class RepositorioClienteEtiquetas extends RepositorioLocal<'cliente_etiqueta'> {
  private readonly reglas: ReglasRelacionesLocales;
  constructor(base: BaseLocal, contexto: ContextoLocal, opciones: OpcionesRepositorio = {}) {
    super(base, contexto, 'cliente_etiqueta', opciones);
    this.reglas = new ReglasRelacionesLocales(base, contexto);
  }

  async asignar(
    cliente_id: string,
    etiqueta_id: string,
  ): Promise<RegistroLocal<'cliente_etiqueta'>> {
    const par = clienteEtiquetaSyncAsignarSchema.parse({ cliente_id, etiqueta_id });
    return this.base.transaction('rw', this.base.tables, async () => {
      await this.base.comprobarContexto(this.contexto);
      await this.autorizar(par, true);
      const filas = await this.base
        .entidad('cliente_etiqueta')
        .where('empresa_id')
        .equals(this.contexto.empresa_id)
        .toArray();
      const existente = filas.find(
        (f) => f.datos.cliente_id === cliente_id && f.datos.etiqueta_id === etiqueta_id,
      );
      if (existente) {
        const datos = clienteEtiquetaSchema.parse(existente.datos);
        if (datos.id !== existente.id || datos.empresa_id !== this.contexto.empresa_id)
          throw new ErrorEscrituraLocal();
        const remoto = await this.base.remotos.get([
          this.contexto.empresa_id,
          this.entidad,
          existente.id,
        ]);
        if (existente.eliminado_en || remoto?.accion === 'delete') throw new ErrorEscrituraLocal();
        return existente;
      }
      const conocidos = await this.base.remotos
        .where('empresa_id')
        .equals(this.contexto.empresa_id)
        .toArray();
      if (
        conocidos.some(
          (c) =>
            c.entidad === 'cliente_etiqueta' &&
            c.asociacion?.cliente_id === cliente_id &&
            c.asociacion.etiqueta_id === etiqueta_id,
        )
      )
        throw new ErrorEscrituraLocal();
      // Un cambio de derechos puede retirar las lecturas conservando una propuesta pendiente.
      const cola = await this.base.outbox
        .where('empresa_id')
        .equals(this.contexto.empresa_id)
        .toArray();
      if (
        cola.some(
          (op) =>
            op.entidad === this.entidad &&
            op.referencias?.some((r) => r.entidad === 'cliente' && r.id === cliente_id) &&
            op.referencias.some((r) => r.entidad === 'etiqueta' && r.id === etiqueta_id),
        )
      )
        throw new ErrorEscrituraLocal();
      const fecha = this.reloj().toISOString();
      const id = this.generarId();
      const datos = clienteEtiquetaSchema.parse({
        id,
        ...par,
        empresa_id: this.contexto.empresa_id,
        version: 1,
        creado_en: fecha,
        actualizado_en: fecha,
        eliminado_en: null,
        creado_por: this.contexto.membresia_id,
        actualizado_por: this.contexto.membresia_id,
      });
      return this.guardar('asignar', datos, null, 0, par);
    });
  }

  async reactivar(
    id: string,
    version: number,
    revisionLocal: number | null,
  ): Promise<RegistroLocal<'cliente_etiqueta'>> {
    idSchema.parse(id);
    versionSchema.parse(version);
    return this.base.transaction('rw', this.base.tables, async () => {
      await this.base.comprobarContexto(this.contexto);
      const fila = await this.base.entidad('cliente_etiqueta').get([this.contexto.empresa_id, id]);
      const remoto = await this.base.remotos.get([this.contexto.empresa_id, this.entidad, id]);
      const conocida = fila?.datos ?? remoto?.asociacion;
      if (!conocida || (fila ? fila.revision_local !== revisionLocal : revisionLocal !== null))
        throw new ErrorEscrituraLocal();
      const datos = clienteEtiquetaSchema.parse(conocida);
      if (datos.id !== id || datos.empresa_id !== this.contexto.empresa_id)
        throw new ErrorEscrituraLocal();
      const base = fila?.version_servidor ?? remoto?.version ?? null;
      if (base === null || base !== version) throw new ErrorEscrituraLocal();
      await this.autorizar(datos, true);
      if (fila && !fila.eliminado_en && remoto?.accion !== 'delete') return fila;
      return this.guardar(
        'reactivar',
        { ...datos, version: base, eliminado_en: null },
        base,
        fila?.revision_local ?? 0,
        {},
      );
    });
  }

  async borrar(id: string, revisionLocal: number): Promise<RegistroLocal<'cliente_etiqueta'>> {
    idSchema.parse(id);
    return this.base.transaction('rw', this.base.tables, async () => {
      await this.base.comprobarContexto(this.contexto);
      const fila = await this.base.entidad('cliente_etiqueta').get([this.contexto.empresa_id, id]);
      if (!fila || fila.eliminado_en || fila.revision_local !== revisionLocal)
        throw new ErrorEscrituraLocal();
      const datos = clienteEtiquetaSchema.parse(fila.datos);
      if (datos.id !== id || datos.empresa_id !== this.contexto.empresa_id)
        throw new ErrorEscrituraLocal();
      await this.autorizar(datos, false);
      return this.guardar(
        'eliminar',
        { ...datos, eliminado_en: this.reloj().toISOString() },
        fila.version_servidor,
        fila.revision_local,
        {},
      );
    });
  }

  private async autorizar(
    par: Pick<ClienteEtiqueta, 'cliente_id' | 'etiqueta_id'>,
    vigente: boolean,
  ) {
    await this.reglas.autorizar(par.cliente_id);
    if (!vigente) return;
    const etiqueta = await this.base
      .entidad('etiqueta')
      .get([this.contexto.empresa_id, par.etiqueta_id]);
    const remoto = await this.base.remotos.get([
      this.contexto.empresa_id,
      'etiqueta',
      par.etiqueta_id,
    ]);
    const datos = etiquetaSchema.safeParse(etiqueta?.datos);
    if (
      !etiqueta ||
      etiqueta.eliminado_en ||
      remoto?.accion === 'delete' ||
      !datos.success ||
      datos.data.id !== par.etiqueta_id ||
      datos.data.empresa_id !== this.contexto.empresa_id ||
      datos.data.eliminado_en
    )
      throw new ErrorEscrituraLocal();
  }

  private async guardar(
    accion: 'asignar' | 'reactivar' | 'eliminar',
    datos: ClienteEtiqueta,
    base_version: number | null,
    anterior: number,
    entrada: Record<string, string>,
  ) {
    const revision_local = anterior + 1;
    if (!Number.isSafeInteger(revision_local)) throw new ErrorEscrituraLocal();
    const fecha = this.reloj().toISOString();
    const previas = await this.base.outbox
      .where('empresa_id')
      .equals(this.contexto.empresa_id)
      .filter((op) => op.entidad === this.entidad && (op.registro_id ?? op.entidad_id) === datos.id)
      .sortBy('orden');
    const op = operacionPushSchema.parse({
      op_id: this.generarId(),
      entidad: this.entidad,
      entidad_id: datos.id,
      tipo: `${this.entidad}.${accion}`,
      base_version,
      datos: entrada,
      creada_en: fecha,
    });
    const fila: RegistroLocal<'cliente_etiqueta'> = {
      id: datos.id,
      empresa_id: this.contexto.empresa_id,
      datos: { ...datos, actualizado_en: fecha, actualizado_por: this.contexto.membresia_id },
      eliminado_en: datos.eliminado_en,
      version_servidor: base_version,
      revision_local,
      estado_sync: 'pendiente',
    };
    await this.base.entidad('cliente_etiqueta').put(fila);
    const referencias: OperacionLocal['referencias'] = [
      { entidad: 'cliente', id: datos.cliente_id },
      { entidad: 'etiqueta', id: datos.etiqueta_id },
    ];
    await this.base.agregarOperacion({
      ...op,
      empresa_id: this.contexto.empresa_id,
      revision_local,
      depende_de: previas.at(-1)?.op_id ?? null,
      estado: 'pendiente',
      intentos: 0,
      referencias,
    });
    return fila;
  }
}
