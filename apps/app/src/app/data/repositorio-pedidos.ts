import {
  pedidoCrearEntradaSchema,
  pedidoCopiaSyncSchema,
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
      await this.base.agregarOperacion(op);
      return fila;
    });
  }

  async editar(id: string, entrada: unknown, revisionLocal: number): Promise<RegistroPedidoLocal> {
    idSchema.parse(id);
    const captura = pedidoCrearEntradaSchema.parse(entrada);
    return this.base.transaction('rw', this.base.tables, async () => {
      await this.base.comprobarContexto(this.contexto);
      const tabla = this.base.entidad('pedido'),
        clave: [string, string] = [this.contexto.empresa_id, id];
      const fila = await tabla.get(clave);
      if (
        !fila ||
        fila.eliminado_en ||
        !Number.isSafeInteger(revisionLocal) ||
        fila.revision_local !== revisionLocal ||
        (await this.base.remotos.get([this.contexto.empresa_id, 'pedido', id]))?.accion === 'delete'
      )
        throw new ErrorEscrituraLocal();
      const anterior = pedidoCopiaSyncSchema.parse(fila.datos);
      const e = {
        ...captura,
        vendedor_id: captura.vendedor_id === undefined ? anterior.vendedor_id : captura.vendedor_id,
        direccion_entrega_id:
          captura.direccion_entrega_id === undefined
            ? anterior.direccion_entrega_id
            : captura.direccion_entrega_id,
      };
      const acceso = new AccesoPedidosLocal(this.base, this.contexto);
      const { perfil } = await acceso.cliente(anterior.cliente_id);
      if (
        perfil.permisos.find((p) => p.clave === 'ventas.ver')?.alcance === 'propios' &&
        anterior.vendedor_id !== this.contexto.membresia_id
      )
        throw new ErrorEscrituraLocal();
      const { cliente } = await this.referencias(e);
      const operaciones = await this.base.outbox
        .where('[empresa_id+entidad+entidad_id]')
        .equals([this.contexto.empresa_id, 'pedido', id])
        .sortBy('orden');
      if (operaciones.some((op) => op.estado === 'error')) throw new ErrorEscrituraLocal();
      const revision = fila.revision_local + 1;
      if (!Number.isSafeInteger(revision)) throw new ErrorEscrituraLocal();
      const fecha = this.reloj().toISOString();
      const datos = proyectarPedidoLocal(e, {
        contexto: this.contexto,
        id,
        fecha,
        cliente_nombre: cliente.nombre,
        anterior,
        generarId: this.generarId,
      });
      const actual: RegistroPedidoLocal = {
        ...fila,
        datos,
        revision_local: revision,
        estado_sync: 'pendiente',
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
        tipo: 'pedido.actualizar',
        base_version: fila.version_servidor ?? 1,
        datos: datosCapturaPedido(e),
        creada_en: fecha,
        revision_local: revision,
        estado: 'pendiente',
        intentos: 0,
        depende_de: operaciones.at(-1)?.op_id ?? null,
        referencias,
        vista_pedido: { cliente_nombre: cliente.nombre },
      };
      await tabla.put(actual);
      await this.base.agregarOperacion(op);
      return actual;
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
