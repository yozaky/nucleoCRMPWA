import {
  notaVentaCrearEntradaSchema,
  notaVentaCopiaSyncSchema,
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
      await this.base.agregarOperacion(op);
      return fila;
    });
  }

  async editar(
    id: string,
    entrada: unknown,
    revisionLocal: number,
  ): Promise<RegistroNotaVentaLocal> {
    idSchema.parse(id);
    const captura = notaVentaCrearEntradaSchema.parse(entrada);
    return this.base.transaction('rw', this.base.tables, async () => {
      await this.base.comprobarContexto(this.contexto);
      const tabla = this.base.entidad('nota_venta'),
        clave: [string, string] = [this.contexto.empresa_id, id];
      const fila = await tabla.get(clave);
      const remoto = await this.base.remotos.get([this.contexto.empresa_id, 'nota_venta', id]);
      if (
        !fila ||
        fila.id !== id ||
        fila.empresa_id !== this.contexto.empresa_id ||
        fila.eliminado_en ||
        !Number.isSafeInteger(revisionLocal) ||
        fila.revision_local !== revisionLocal ||
        remoto?.accion === 'delete' ||
        (remoto?.accion === 'upsert' &&
          notaVentaCopiaSyncSchema.parse(remoto.datos).estado !== 'borrador')
      )
        throw new ErrorEscrituraLocal();
      const anterior = notaVentaCopiaSyncSchema.parse(fila.datos);
      const e = {
        ...captura,
        vendedor_id: captura.vendedor_id === undefined ? anterior.vendedor_id : captura.vendedor_id,
        almacen_id: captura.almacen_id === undefined ? anterior.almacen_id : captura.almacen_id,
      };
      const acceso = new AccesoNotasVentaLocal(this.base, this.contexto);
      const { perfil } = await acceso.cliente(anterior.cliente_id);
      if (
        perfil.permisos.find((p) => p.clave === 'ventas.ver')?.alcance === 'propios' &&
        anterior.vendedor_id !== this.contexto.membresia_id
      )
        throw new ErrorEscrituraLocal();
      const { cliente } = await this.referencias(e);
      const operaciones = await this.base.outbox
        .where('[empresa_id+entidad+entidad_id]')
        .equals([this.contexto.empresa_id, 'nota_venta', id])
        .sortBy('orden');
      if (operaciones.some((op) => op.estado === 'error' || op.tipo === 'nota_venta.emitir'))
        throw new ErrorEscrituraLocal();
      const revision = fila.revision_local + 1;
      if (!Number.isSafeInteger(revision)) throw new ErrorEscrituraLocal();
      const fecha = this.reloj().toISOString();
      const datos = proyectarNotaVentaLocal(e, {
        contexto: this.contexto,
        id,
        fecha,
        cliente_nombre: cliente.nombre,
        anterior,
        generarId: this.generarId,
      });
      const actual: RegistroNotaVentaLocal = {
        ...fila,
        datos,
        revision_local: revision,
        estado_sync: 'pendiente',
      };
      const referencias: NonNullable<OperacionLocal['referencias']> = [
        { entidad: 'cliente', id: e.cliente_id },
      ];
      const op: OperacionLocal = {
        empresa_id: this.contexto.empresa_id,
        op_id: idSchema.parse(this.generarId()),
        entidad: 'nota_venta',
        entidad_id: id,
        tipo: 'nota_venta.actualizar',
        base_version: fila.version_servidor ?? 1,
        datos: datosCapturaNotaVenta(e),
        creada_en: fecha,
        revision_local: revision,
        estado: 'pendiente',
        intentos: 0,
        depende_de: operaciones.at(-1)?.op_id ?? null,
        referencias,
        vista_nota_venta: { cliente_nombre: cliente.nombre },
      };
      await tabla.put(actual);
      await this.base.agregarOperacion(op);
      return actual;
    });
  }

  async emitir(id: string, revisionLocal: number): Promise<RegistroNotaVentaLocal> {
    idSchema.parse(id);
    return this.base.transaction('rw', this.base.tables, async () => {
      const acceso = new AccesoNotasVentaLocal(this.base, this.contexto);
      await acceso.autorizar();
      const fila = await this.base.entidad('nota_venta').get([this.contexto.empresa_id, id]);
      const copia = notaVentaCopiaSyncSchema.parse(fila?.datos);
      const { perfil } = await acceso.cliente(copia.cliente_id);
      const remoto = await this.base.remotos.get([this.contexto.empresa_id, 'nota_venta', id]);
      if (
        !fila ||
        fila.id !== id ||
        fila.empresa_id !== this.contexto.empresa_id ||
        fila.eliminado_en ||
        !Number.isSafeInteger(revisionLocal) ||
        fila.revision_local !== revisionLocal ||
        copia.estado !== 'borrador' ||
        copia.creado_por !== this.contexto.membresia_id ||
        remoto?.accion === 'delete' ||
        (remoto?.accion === 'upsert' &&
          notaVentaCopiaSyncSchema.parse(remoto.datos).estado !== 'borrador') ||
        (perfil.permisos.some(
          (p) => ['ventas.ver', 'ventas.emitir'].includes(p.clave) && p.alcance === 'propios',
        ) &&
          copia.vendedor_id !== this.contexto.membresia_id)
      )
        throw new ErrorEscrituraLocal();
      if (copia.almacen_id) await acceso.almacen(copia.almacen_id);
      const operaciones = await this.base.outbox
        .where('[empresa_id+entidad+entidad_id]')
        .equals([this.contexto.empresa_id, 'nota_venta', id])
        .sortBy('orden');
      if (operaciones.some((op) => op.estado === 'error' || op.tipo === 'nota_venta.emitir'))
        throw new ErrorEscrituraLocal();
      const revision = fila.revision_local + 1;
      if (!Number.isSafeInteger(revision)) throw new ErrorEscrituraLocal();
      await this.base.agregarOperacion({
        empresa_id: this.contexto.empresa_id,
        op_id: idSchema.parse(this.generarId()),
        entidad: 'nota_venta',
        entidad_id: id,
        tipo: 'nota_venta.emitir',
        base_version: fila.version_servidor ?? 1,
        datos: {},
        creada_en: this.reloj().toISOString(),
        revision_local: revision,
        estado: 'pendiente',
        intentos: 0,
        depende_de: operaciones.at(-1)?.op_id ?? null,
        referencias: [{ entidad: 'cliente', id: copia.cliente_id }],
        vista_nota_venta: { cliente_nombre: copia.cliente_nombre },
      });
      // El comando es provisional: no inventar emisión, vencimiento, saldo ni stock.
      const actual: RegistroNotaVentaLocal = {
        ...fila,
        datos: copia,
        revision_local: revision,
        estado_sync: 'pendiente',
      };
      await this.base.entidad('nota_venta').put(actual);
      return actual;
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
