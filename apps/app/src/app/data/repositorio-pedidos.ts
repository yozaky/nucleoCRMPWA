import {
  pedidoCrearEntradaSchema,
  crearId,
  idSchema,
  type PedidoCopiaSync,
  type PedidoCrearEntrada,
} from 'shared';
import { BaseLocal } from './base-local.js';
import type { ContextoLocal, OperacionLocal, RegistroLectura } from './modelos-locales.js';
import type { OpcionesRepositorio } from './repositorio-local.js';
import { ErrorEscrituraLocal } from './repositorio-local.js';
import { AccesoPedidosLocal } from './acceso-pedidos-local.js';
import { datosCapturaPedido, proyectarPedidoLocal } from './pedido-proyeccion.js';

export type RegistroPedidoLocal = RegistroLectura<'pedido'> & {
  datos: PedidoCopiaSync;
};

export class RepositorioPedidos {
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

  async crear(entrada: unknown): Promise<RegistroPedidoLocal> {
    const e = pedidoCrearEntradaSchema.parse(entrada);
    return this.base.transaction('rw', this.base.tables, async () => {
      const { cliente } = await this.referencias(e);
      const id = idSchema.parse(this.generarId()),
        fecha = this.reloj().toISOString();
      const datos = proyectarPedidoLocal(e, {
        contexto: this.contexto,
        id,
        fecha,
        cliente_nombre: cliente.nombre,
        generarId: this.generarId,
      });
      const fila: RegistroPedidoLocal = {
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
      if (e.direccion_entrega_id)
        referencias.push({ entidad: 'direccion', id: e.direccion_entrega_id });
      const op: OperacionLocal = {
        empresa_id: this.contexto.empresa_id,
        op_id: idSchema.parse(this.generarId()),
        entidad: 'pedido',
        entidad_id: id,
        tipo: 'pedido.crear',
        base_version: null,
        datos: datosCapturaPedido(e),
        creada_en: fecha,
        revision_local: 1,
        estado: 'pendiente',
        intentos: 0,
        depende_de: null,
        referencias,
        vista_pedido: { cliente_nombre: cliente.nombre },
      };
      await this.base.entidad('pedido').add(fila);
      await this.base.outbox.add(op);
      return fila;
    });
  }

  private async referencias(e: PedidoCrearEntrada) {
    const acceso = new AccesoPedidosLocal(this.base, this.contexto);
    const resultado = await acceso.cliente(e.cliente_id);
    const alcance = resultado.perfil.permisos.find((p) => p.clave === 'ventas.cotizar')?.alcance;
    if (
      alcance === 'propios' &&
      e.vendedor_id !== undefined &&
      e.vendedor_id !== this.contexto.membresia_id
    )
      throw new ErrorEscrituraLocal();
    if (e.direccion_entrega_id) await acceso.direccion(e.direccion_entrega_id, e.cliente_id);
    return resultado;
  }
}
