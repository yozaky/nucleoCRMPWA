import { cotizacionCrearEntradaSchema, crearId, idSchema, type CotizacionCopiaSync } from 'shared';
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
      const acceso = new AccesoCotizacionesLocal(this.base, this.contexto);
      const { perfil, cliente } = await acceso.cliente(e.cliente_id);
      const alcance = perfil.permisos.find((p) => p.clave === 'ventas.cotizar')?.alcance;
      if (
        alcance === 'propios' &&
        e.vendedor_id !== undefined &&
        e.vendedor_id !== this.contexto.membresia_id
      )
        throw new ErrorEscrituraLocal();
      if (e.oportunidad_id) await acceso.oportunidad(e.oportunidad_id, e.cliente_id);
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
      await this.base.outbox.add(op);
      return fila;
    });
  }
}
