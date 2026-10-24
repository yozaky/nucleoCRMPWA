import {
  notaVentaCrearEntradaSchema,
  crearId,
  idSchema,
  type NotaVentaCopiaSync,
  type NotaVentaCrearEntrada,
} from 'shared';
import { BaseLocal } from './base-local.js';
import type { ContextoLocal, OperacionLocal, RegistroLectura } from './modelos-locales.js';
import type { OpcionesRepositorio } from './repositorio-local.js';
import { ErrorEscrituraLocal } from './repositorio-local.js';
import { AccesoNotasVentaLocal } from './acceso-notas-venta-local.js';
import { datosCapturaNotaVenta, proyectarNotaVentaLocal } from './nota-venta-proyeccion.js';

export type RegistroNotaVentaLocal = RegistroLectura<'nota_venta'> & {
  datos: NotaVentaCopiaSync;
};

export class RepositorioNotasVenta {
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

  async crear(entrada: unknown): Promise<RegistroNotaVentaLocal> {
    const e = notaVentaCrearEntradaSchema.parse(entrada);
    return this.base.transaction('rw', this.base.tables, async () => {
      const { cliente } = await this.referencias(e);
      const id = idSchema.parse(this.generarId()),
        fecha = this.reloj().toISOString();
      const datos = proyectarNotaVentaLocal(e, {
        contexto: this.contexto,
        id,
        fecha,
        cliente_nombre: cliente.nombre,
        generarId: this.generarId,
      });
      const fila: RegistroNotaVentaLocal = {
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
      const op: OperacionLocal = {
        empresa_id: this.contexto.empresa_id,
        op_id: idSchema.parse(this.generarId()),
        entidad: 'nota_venta',
        entidad_id: id,
        tipo: 'nota_venta.crear',
        base_version: null,
        datos: datosCapturaNotaVenta(e),
        creada_en: fecha,
        revision_local: 1,
        estado: 'pendiente',
        intentos: 0,
        depende_de: null,
        referencias,
        vista_nota_venta: { cliente_nombre: cliente.nombre },
      };
      await this.base.entidad('nota_venta').add(fila);
      await this.base.outbox.add(op);
      return fila;
    });
  }

  private async referencias(e: NotaVentaCrearEntrada) {
    const acceso = new AccesoNotasVentaLocal(this.base, this.contexto);
    const resultado = await acceso.cliente(e.cliente_id);
    const alcance = resultado.perfil.permisos.find((p) => p.clave === 'ventas.emitir')?.alcance;
    if (
      alcance === 'propios' &&
      e.vendedor_id !== undefined &&
      e.vendedor_id !== this.contexto.membresia_id
    )
      throw new ErrorEscrituraLocal();
    if (e.almacen_id) await acceso.almacen(e.almacen_id);
    return resultado;
  }
}
