import {
  cotizacionCrearEntradaSchema,
  cotizacionCopiaSyncSchema,
  crearId,
  idSchema,
  type CotizacionCopiaSync,
  type CotizacionCrearEntrada,
} from 'shared';
import { BaseLocal } from './base-local.js';
import type { ContextoLocal, OperacionLocal, RegistroLectura } from './modelos-locales.js';
import type { OpcionesRepositorio } from './repositorio-local.js';
import { ErrorEscrituraLocal } from './repositorio-local.js';
import { AccesoCotizacionesLocal } from './acceso-cotizaciones-local.js';
import { datosCapturaCotizacion, proyectarCotizacionLocal } from './cotizacion-proyeccion.js';

export type RegistroCotizacionLocal = RegistroLectura<'cotizacion'> & {
  datos: CotizacionCopiaSync;
};

export class RepositorioCotizaciones {
  private readonly contexto: ContextoLocal;
  private readonly reloj: () => Date;
  private readonly generarId: () => string;
  constructor(
    private readonly base: BaseLocal,
    contexto: ContextoLocal,
    opciones: OpcionesRepositorio = {},
  ) {
    this.contexto = Object.freeze({ ...contexto });
    this.reloj = opciones.reloj ?? (() => new Date());
    this.generarId = opciones.generarId ?? crearId;
  }

  async crear(entrada: unknown): Promise<RegistroCotizacionLocal> {
    const e = cotizacionCrearEntradaSchema.parse(entrada);
    return this.base.transaction('rw', this.base.tables, async () => {
      const { cliente } = await this.referencias(e);
      const id = idSchema.parse(this.generarId()),
        fecha = this.reloj().toISOString();
      const datos = proyectarCotizacionLocal(e, {
        contexto: this.contexto,
        id,
        fecha,
        cliente_nombre: cliente.nombre,
        generarId: this.generarId,
      });
      const fila: RegistroCotizacionLocal = {
        empresa_id: this.contexto.empresa_id,
        id,
        datos,
        version_servidor: null,
        revision_local: 1,
        estado_sync: 'pendiente',
        eliminado_en: null,
      };
      const referencias: NonNullable<OperacionLocal['referencias']> = [
        { entidad: 'cliente', id: e.cliente_id },
      ];
      if (e.oportunidad_id) referencias.push({ entidad: 'oportunidad', id: e.oportunidad_id });
      const op: OperacionLocal = {
        empresa_id: this.contexto.empresa_id,
        op_id: idSchema.parse(this.generarId()),
        entidad: 'cotizacion',
        entidad_id: id,
        tipo: 'cotizacion.crear',
        base_version: null,
        datos: datosCapturaCotizacion(e),
        creada_en: fecha,
        revision_local: 1,
        estado: 'pendiente',
        intentos: 0,
        depende_de: null,
        referencias,
        vista_cotizacion: { cliente_nombre: cliente.nombre },
      };
      await this.base.entidad('cotizacion').add(fila);
      await this.base.agregarOperacion(op);
      return fila;
    });
  }

  async editar(
    id: string,
    entrada: unknown,
    revisionLocal: number,
  ): Promise<RegistroCotizacionLocal> {
    idSchema.parse(id);
    const e = cotizacionCrearEntradaSchema.parse(entrada);
    return this.base.transaction('rw', this.base.tables, async () => {
      await this.base.comprobarContexto(this.contexto);
      const tabla = this.base.entidad('cotizacion'),
        clave: [string, string] = [this.contexto.empresa_id, id];
      const fila = await tabla.get(clave);
      if (
        !fila ||
        fila.eliminado_en ||
        !Number.isSafeInteger(revisionLocal) ||
        fila.revision_local !== revisionLocal ||
        (await this.base.remotos.get([this.contexto.empresa_id, 'cotizacion', id]))?.accion ===
          'delete'
      )
        throw new ErrorEscrituraLocal();
      const anterior = cotizacionCopiaSyncSchema.parse(fila.datos);
      const acceso = new AccesoCotizacionesLocal(this.base, this.contexto);
      const { perfil } = await acceso.cliente(anterior.cliente_id);
      if (
        perfil.permisos.find((p) => p.clave === 'ventas.ver')?.alcance === 'propios' &&
        anterior.vendedor_id !== this.contexto.membresia_id
      )
        throw new ErrorEscrituraLocal();
      const { cliente } = await this.referencias(e);
      const operaciones = await this.base.outbox
        .where('[empresa_id+entidad+entidad_id]')
        .equals([this.contexto.empresa_id, 'cotizacion', id])
        .sortBy('orden');
      if (operaciones.some((op) => op.estado === 'error')) throw new ErrorEscrituraLocal();
      const revision = fila.revision_local + 1;
      if (!Number.isSafeInteger(revision)) throw new ErrorEscrituraLocal();
      const fecha = this.reloj().toISOString();
      const datos = proyectarCotizacionLocal(e, {
        contexto: this.contexto,
        id,
        fecha,
        cliente_nombre: cliente.nombre,
        anterior,
        generarId: this.generarId,
      });
      const actual: RegistroCotizacionLocal = {
        ...fila,
        datos,
        revision_local: revision,
        estado_sync: 'pendiente',
      };
      const referencias: NonNullable<OperacionLocal['referencias']> = [
        { entidad: 'cliente', id: e.cliente_id },
      ];
      if (e.oportunidad_id) referencias.push({ entidad: 'oportunidad', id: e.oportunidad_id });
      const op: OperacionLocal = {
        empresa_id: this.contexto.empresa_id,
        op_id: idSchema.parse(this.generarId()),
        entidad: 'cotizacion',
        entidad_id: id,
        tipo: 'cotizacion.actualizar',
        base_version: fila.version_servidor ?? 1,
        datos: datosCapturaCotizacion(e),
        creada_en: fecha,
        revision_local: revision,
        estado: 'pendiente',
        intentos: 0,
        depende_de: operaciones.at(-1)?.op_id ?? null,
        referencias,
        vista_cotizacion: { cliente_nombre: cliente.nombre },
      };
      await tabla.put(actual);
      await this.base.agregarOperacion(op);
      return actual;
    });
  }

  private async referencias(e: CotizacionCrearEntrada) {
    const acceso = new AccesoCotizacionesLocal(this.base, this.contexto);
    const resultado = await acceso.cliente(e.cliente_id);
    const alcance = resultado.perfil.permisos.find((p) => p.clave === 'ventas.cotizar')?.alcance;
    if (
      alcance === 'propios' &&
      e.vendedor_id !== undefined &&
      e.vendedor_id !== this.contexto.membresia_id
    )
      throw new ErrorEscrituraLocal();
    if (e.oportunidad_id) await acceso.oportunidad(e.oportunidad_id, e.cliente_id);
    return resultado;
  }
}
