import { PartidasVentaService } from '../documentos-venta/partidas-venta.service.js';
import { EmisionNotaService } from './emision-nota.service.js';
import { InventarioService } from '../inventario/inventario.service.js';
import { ActividadesService } from '../crm/actividades.service.js';
import { CotizacionesService } from '../cotizaciones/cotizaciones.service.js';
import { PedidosService } from '../pedidos/pedidos.service.js';
import { Injectable, NotFoundException } from '@nestjs/common';
import {
  calcularTotales,
  origenNotaEntradaSchema,
  notaVentaCancelarComandoSchema,
  crearId,
  idSchema,
  notaVentaCrearEntradaSchema,
  notaVentaActualizarEntradaSchema,
  notaVentaDetalleSchema,
  notasVentaListaSchema,
  type NotaVentaCrearEntrada,
  type NotaVentaActualizarEntrada,
  type NotasVentaConsulta,
  type NotaVentaDetalle,
  type CotizacionPartida,
  type PedidoPartida,
  type OrigenNotaEntrada,
} from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { TenantGuard } from '../auth/tenant.guard.js';
import { DerechosService } from '../planes/derechos.service.js';
import { LimitesService } from '../planes/limites.service.js';
import { ClienteRelacionesService } from '../clientes/cliente-relaciones.service.js';
import { ClienteReglasService } from '../clientes/cliente-reglas.service.js';
import { FoliosService } from '../folios/folios.service.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { Prisma, type NotaVenta } from '../generated/prisma/client.js';
import { datosNotaVenta, datosNotaVentaPartida } from './nota-venta-respuesta.js';
type Cabecera = Omit<NotaVentaCrearEntrada, 'partidas'>;
type CabeceraOrigen = Pick<
  NotaVentaDetalle['nota_venta'],
  | 'cliente_id'
  | 'vendedor_id'
  | 'pedido_id'
  | 'cotizacion_id'
  | 'subtotal'
  | 'descuento_total'
  | 'impuestos_total'
  | 'total'
  | 'notas'
>;
const DecimalNota = Prisma.Decimal.clone({ precision: 40 });
@Injectable()
export class NotasVentaService {
  constructor(
    private readonly cotizaciones: CotizacionesService,
    private readonly pedidos: PedidosService,
    private readonly emision: EmisionNotaService,
    private readonly inventario: InventarioService,
    private readonly actividades: ActividadesService,
    private readonly preparador: PartidasVentaService,
    private readonly tenant: TenantContext,
    private readonly autorizacion: AutorizacionService,
    private readonly membresias: TenantGuard,
    private readonly derechos: DerechosService,
    private readonly limites: LimitesService,
    private readonly clientes: ClienteRelacionesService,
    private readonly personas: ClienteReglasService,
    private readonly folios: FoliosService,
    private readonly bitacora: BitacoraService,
  ) {}
  private async filtro() {
    await this.autorizacion.exigir('ventas.ver', 'clientes.ver');
    const derecho = await this.derechos.vigentes();
    if (!derecho.capacidades.includes('ventas'))
      throw new ProblemException(403, 'CAPACIDAD_NO_DISPONIBLE', 'El plan no incluye ventas.');
    if (derecho.modo === 'exportacion')
      throw new ProblemException(403, 'SIN_PERMISO', 'La suscripción solo permite exportar.');
    return {
      empresa_id: this.tenant.sesion.empresa_id,
      eliminado_en: null,
      ...(await this.autorizacion.filtroPropiedad('ventas.ver', 'vendedor_id')),
      cliente: {
        is: {
          eliminado_en: null,
          bloqueado_en: null,
          anonimizado_en: null,
          ...(await this.autorizacion.filtroPropiedad('clientes.ver', 'responsable_id')),
        },
      },
    } satisfies Prisma.NotaVentaWhereInput;
  }
  private async escritura() {
    await this.tenant.db
      .$queryRaw`SELECT id FROM usuario WHERE id=${this.tenant.sesion.usuario_id}::uuid FOR KEY SHARE`;
    await this.limites.bloquearEmpresa();
    await this.membresias.canActivate();
    await this.autorizacion.exigir('ventas.emitir', 'ventas.ver', 'clientes.ver');
    const d = await this.derechos.vigentes();
    if (!d.capacidades.includes('ventas'))
      throw new ProblemException(403, 'CAPACIDAD_NO_DISPONIBLE', 'El plan no incluye ventas.');
    if (d.modo !== 'escritura')
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'La suscripción no permite guardar notas de venta.',
      );
  }
  private async obtener(id: string, escritura = false) {
    const referencia = await this.tenant.db.notaVenta.findFirst({
      where: { ...(await this.filtro()), id },
      select: { cliente_id: true },
    });
    if (!referencia) throw new NotFoundException();
    await this.autorizarCliente(referencia.cliente_id);
    const empresa = this.tenant.sesion.empresa_id;
    // La escritura de saldo bloquea al cliente antes de la nota, también ante lectores concurrentes.
    if (escritura)
      await this.tenant.db
        .$queryRaw`SELECT id FROM cliente WHERE empresa_id=${empresa}::uuid AND id=${referencia.cliente_id}::uuid FOR UPDATE`;
    if (escritura)
      await this.tenant.db
        .$queryRaw`SELECT id FROM nota_venta WHERE empresa_id=${empresa}::uuid AND id=${id}::uuid FOR UPDATE`;
    else
      await this.tenant.db
        .$queryRaw`SELECT id FROM nota_venta WHERE empresa_id=${empresa}::uuid AND id=${id}::uuid FOR SHARE`;
    const f = await this.tenant.db.notaVenta.findFirst({
      where: { ...(await this.filtro()), id },
    });
    if (!f) throw new NotFoundException();
    if (f.cliente_id !== referencia.cliente_id)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'La nota de venta cambió de cliente. Vuelve a abrirla.',
      );
    return f;
  }
  async listar(c: NotasVentaConsulta) {
    const where = await this.filtro();
    if (c.cliente_id) await this.autorizarCliente(c.cliente_id);
    const filas = await this.tenant.db.notaVenta.findMany({
      where: {
        AND: [
          where,
          c.cursor ? { id: { gt: c.cursor } } : {},
          c.cliente_id ? { cliente_id: c.cliente_id } : {},
          c.estado ? { estado: c.estado } : {},
          c.estatus_cobro ? { estatus_cobro: c.estatus_cobro } : {},
          c.q
            ? {
                OR: [
                  { folio: { contains: c.q, mode: 'insensitive' } },
                  { cliente: { is: { nombre: { contains: c.q, mode: 'insensitive' } } } },
                ],
              }
            : {},
        ],
      },
      orderBy: { id: 'asc' },
      take: c.limit + 1,
      include: { cliente: { select: { nombre: true } } },
    });
    const datos = filas
      .slice(0, c.limit)
      .map(({ cliente, ...f }) => ({ ...datosNotaVenta(f), cliente_nombre: cliente.nombre }));
    return notasVentaListaSchema.parse({
      datos,
      siguiente_cursor: filas.length > c.limit ? (datos.at(-1)?.id ?? null) : null,
    });
  }
  async consultar(id: string) {
    return this.detalle(await this.obtener(id));
  }
  /** Mantiene bloqueados cliente y cabecera mientras reúne las partidas de la copia. */
  async copiaParaDescarga(id: string) {
    return this.detalle(await this.obtener(id, true));
  }
  /** También al repetir una operación se comprueban derechos y autor vigentes. */
  async paraSync(id: string) {
    await this.escritura();
    const f = await this.obtener(id, true);
    if (f.creado_por !== this.tenant.sesion.membresia_id)
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'Solo quien creó la nota puede sincronizar su borrador.',
      );
    return this.detalle(f);
  }
  private async detalle(f: NotaVenta) {
    const cliente = await this.tenant.db.cliente.findUnique({
      where: { empresa_id_id: { empresa_id: f.empresa_id, id: f.cliente_id } },
      select: { nombre: true },
    });
    if (!cliente) throw new NotFoundException();
    const filas = await this.tenant.db.notaVentaPartida.findMany({
      where: { empresa_id: f.empresa_id, nota_venta_id: f.id, eliminado_en: null },
      orderBy: [{ orden: 'asc' }, { id: 'asc' }],
      take: 101,
    });
    const costos = (await this.autorizacion.perfil()).permisos.some(
      (p) => p.clave === 'costos.ver',
    );
    return notaVentaDetalleSchema.parse({
      nota_venta: datosNotaVenta(f),
      cliente_nombre: cliente.nombre,
      partidas: filas.map((p) => datosNotaVentaPartida(p, costos)),
    });
  }
  private async autorizarCliente(id: string) {
    if (this.tenant.sesion.rol !== 'caja_almacen') return this.clientes.autorizarConsulta(id);
    // Caja solo necesita la referencia operativa; no recibe relaciones privadas del CRM.
    const filas = await this.tenant.db.$queryRaw<
      Array<{ id: string }>
    >`SELECT id FROM cliente WHERE empresa_id=${this.tenant.sesion.empresa_id}::uuid AND id=${id}::uuid AND eliminado_en IS NULL AND bloqueado_en IS NULL AND anonimizado_en IS NULL FOR SHARE`;
    if (!filas.length) throw new NotFoundException();
  }
  private async referencias(e: Cabecera) {
    await this.autorizarCliente(e.cliente_id);
    const alcance = await this.autorizacion.alcance('ventas.emitir');
    if (alcance === 'propios' && e.vendedor_id !== this.tenant.sesion.membresia_id)
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'Solo puedes preparar notas de venta a tu nombre.',
      );
    await this.personas.responsable(e.vendedor_id ?? null, alcance);
    if (e.almacen_id) {
      const filas = await this.tenant.db.$queryRaw<
        Array<{ id: string }>
      >`SELECT id FROM almacen WHERE empresa_id=${this.tenant.sesion.empresa_id}::uuid AND id=${e.almacen_id}::uuid AND activo AND eliminado_en IS NULL FOR SHARE`;
      if (!filas.length) throw new NotFoundException();
    }
  }
  private cabecera(e: Cabecera) {
    return {
      cliente_id: e.cliente_id,
      vendedor_id: e.vendedor_id ?? null,
      fecha_emision: new Date(e.fecha_emision + 'T00:00:00Z'),
      condicion_pago: e.condicion_pago,
      moneda: 'MXN',
      notas: e.notas ?? null,
      almacen_id: e.almacen_id ?? null,
    };
  }
  private partidas(entradas: NotaVentaCrearEntrada['partidas']) {
    return this.preparador.preparar(entradas);
  }
  private guardarPartidas(
    id: string,
    partidas: Awaited<ReturnType<NotasVentaService['partidas']>>,
  ) {
    const { empresa_id, membresia_id } = this.tenant.sesion;
    return this.tenant.db.notaVentaPartida.createMany({
      data: partidas.map((p) => ({
        ...p,
        id: crearId(),
        empresa_id,
        nota_venta_id: id,
        creado_por: membresia_id,
        actualizado_por: membresia_id,
      })),
    });
  }
  async crear(
    entrada: NotaVentaCrearEntrada,
    auditoria: DatosAuditoria,
    id = crearId(),
    desdeSync = false,
  ) {
    const e = notaVentaCrearEntradaSchema.parse(entrada);
    idSchema.parse(id);
    await this.escritura();
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const cabecera = {
      ...e,
      vendedor_id: e.vendedor_id === undefined ? membresia_id : e.vendedor_id,
    };
    await this.referencias(cabecera);
    const partidas = await this.partidas(e.partidas),
      totales = calcularTotales(partidas);
    const f = await this.tenant.db.notaVenta.create({
      data: {
        ...this.cabecera(cabecera),
        ...totales,
        id,
        empresa_id,
        folio: await this.folios.siguiente('nota_venta'),
        folio_local: desdeSync ? 'Borrador local' : null,
        creado_por: membresia_id,
        actualizado_por: membresia_id,
      },
    });
    await this.guardarPartidas(f.id, partidas);
    await this.bitacora.registrar(
      { accion: 'crear', entidad_tipo: 'nota_venta', entidad_id: f.id },
      auditoria,
    );
    return this.detalle(f);
  }
  async actualizar(id: string, entrada: NotaVentaActualizarEntrada, auditoria: DatosAuditoria) {
    const e = notaVentaActualizarEntradaSchema.parse(entrada);
    await this.escritura();
    const f = await this.obtener(id, true);
    if (f.estado !== 'borrador')
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Solo puedes editar una nota de venta en borrador.',
      );
    if (f.creado_por !== this.tenant.sesion.membresia_id)
      throw new ProblemException(403, 'SIN_PERMISO', 'Solo quien creó el borrador puede editarlo.');
    if (f.version !== e.version)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'La nota de venta cambió. Actualiza antes de guardar.',
      );
    if (
      (f.pedido_id || f.cotizacion_id) &&
      (e.partidas !== undefined ||
        (e.cliente_id !== undefined && e.cliente_id !== f.cliente_id) ||
        (e.vendedor_id !== undefined && e.vendedor_id !== f.vendedor_id))
    )
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Conserva el cliente, vendedor y partidas del documento de origen. Puedes ajustar fecha, condición de pago, almacén y notas.',
      );
    const anterior = datosNotaVenta(f);
    const cabecera = {
      cliente_id: e.cliente_id ?? f.cliente_id,
      vendedor_id: e.vendedor_id === undefined ? f.vendedor_id : e.vendedor_id,
      fecha_emision: e.fecha_emision ?? anterior.fecha_emision,
      condicion_pago: e.condicion_pago ?? (f.condicion_pago as Cabecera['condicion_pago']),
      almacen_id: e.almacen_id === undefined ? f.almacen_id : e.almacen_id,
      notas: e.notas === undefined ? f.notas : e.notas,
    };
    await this.referencias(cabecera);
    const partidas = e.partidas ? await this.partidas(e.partidas) : null;
    const final = await this.tenant.db.notaVenta.update({
      where: { empresa_id_id: { empresa_id: f.empresa_id, id: f.id }, version: f.version },
      data: {
        ...this.cabecera(cabecera),
        ...(partidas ? calcularTotales(partidas) : {}),
        actualizado_por: this.tenant.sesion.membresia_id,
      },
    });
    if (partidas) {
      await this.tenant.db.notaVentaPartida.updateMany({
        where: { empresa_id: f.empresa_id, nota_venta_id: id, eliminado_en: null },
        data: { eliminado_en: new Date(), actualizado_por: this.tenant.sesion.membresia_id },
      });
      await this.guardarPartidas(id, partidas);
    }
    await this.bitacora.registrar(
      { accion: 'actualizar', entidad_tipo: 'nota_venta', entidad_id: id },
      auditoria,
    );
    return this.detalle(final);
  }
  private async recalcularSaldoCliente(cliente_id: string) {
    const empresa_id = this.tenant.sesion.empresa_id;
    const [fila] = await this.tenant.db.$queryRaw<
      Array<{ saldo: string }>
    >`SELECT coalesce(sum(saldo),0)::text saldo FROM nota_venta WHERE empresa_id=${empresa_id}::uuid AND cliente_id=${cliente_id}::uuid AND estado='emitida' AND eliminado_en IS NULL`;
    const saldo = new DecimalNota(fila?.saldo ?? '0');
    if (saldo.gt('999999999999.99'))
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'El saldo del cliente excedería el máximo permitido.',
      );
    await this.tenant.db.cliente.update({
      where: { empresa_id_id: { empresa_id, id: cliente_id } },
      data: { saldo_cache: saldo.toFixed(2), actualizado_por: this.tenant.sesion.membresia_id },
    });
  }
  private async registrarEstado(f: NotaVenta, auditoria: DatosAuditoria) {
    await this.actividades.documento(
      f.cliente_id,
      'nota_venta',
      f.id,
      `Nota de venta ${f.folio}: ${f.estado}.`,
    );
    await this.bitacora.registrar(
      { accion: 'actualizar', entidad_tipo: 'nota_venta', entidad_id: f.id },
      auditoria,
    );
    return this.detalle(f);
  }
  async emitir(
    id: string,
    entrada: { version: number },
    clave: unknown,
    auditoria: DatosAuditoria,
  ) {
    await this.escritura();
    const f = await this.obtener(id, true),
      p = await this.emision.preparar(f, entrada, clave);
    if (p.repetida) return this.detalle(f);
    const ahora = new Date(),
      { empresa_id, membresia_id } = this.tenant.sesion;
    for (const { partida, costo, inventario } of p.partidas) {
      if (inventario) {
        if (!p.almacen_id || !partida.producto_id)
          throw new ProblemException(
            409,
            'ESTADO_INVALIDO',
            'Revisa el producto y almacén antes de emitir.',
          );
        await this.inventario.registrarMovimiento({
          almacen_id: p.almacen_id,
          producto_id: partida.producto_id,
          tipo: 'salida',
          cantidad: partida.cantidad.negated().toFixed(3),
          costo_unitario: costo,
          motivo: `Emisión ${f.folio}.`,
          ref_tipo: 'nota_venta',
          ref_id: id,
          ref_partida_id: partida.id,
          revierte_a: null,
          clave_idempotencia: `nv:${partida.id}`,
          ocurrio_en: ahora.toISOString(),
        });
      }
      await this.tenant.db.notaVentaPartida.update({
        where: { empresa_id_id: { empresa_id, id: partida.id } },
        data: { costo_unitario: costo, actualizado_por: membresia_id },
      });
    }
    const final = await this.tenant.db.notaVenta.update({
      where: { empresa_id_id: { empresa_id, id }, version: p.version },
      data: {
        estado: 'emitida',
        almacen_id: p.almacen_id,
        fecha_vencimiento: new Date(p.vencimiento + 'T00:00:00Z'),
        emitida_en: ahora,
        clave_emision: p.clave,
        version_emision: p.version,
        total_pagado: '0.00',
        saldo: f.total.toFixed(2),
        estatus_cobro: f.total.isZero()
          ? 'pagada'
          : p.vencimiento < p.hoy
            ? 'vencida'
            : 'pendiente',
        actualizado_por: membresia_id,
      },
    });
    await this.recalcularSaldoCliente(f.cliente_id);
    return this.registrarEstado(final, auditoria);
  }
  async cancelar(
    id: string,
    entrada: { version: number; motivo_cancelacion: string },
    auditoria: DatosAuditoria,
  ) {
    const e = notaVentaCancelarComandoSchema.parse(entrada);
    await this.escritura();
    await this.autorizacion.exigir('ventas.cancelar');
    const f = await this.obtener(id, true);
    if (f.version !== e.version)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'La nota cambió. Actualiza antes de cancelar.',
      );
    if (f.estado !== 'emitida')
      throw new ProblemException(409, 'ESTADO_INVALIDO', 'Solo puedes cancelar notas emitidas.');
    if (!f.total_pagado.isZero())
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Desaplica o cancela los pagos antes de cancelar la nota.',
      );
    const movimientos = await this.tenant.db.movimientoInventario.findMany({
      where: {
        empresa_id: f.empresa_id,
        ref_tipo: 'nota_venta',
        ref_id: id,
        tipo: 'salida',
        revierte_a: null,
      },
      orderBy: { id: 'asc' },
    });
    const ahora = new Date();
    for (const m of movimientos)
      await this.inventario.registrarMovimiento({
        almacen_id: m.almacen_id,
        producto_id: m.producto_id,
        tipo: 'devolucion',
        cantidad: m.cantidad.negated().toFixed(3),
        costo_unitario: m.costo_unitario?.toFixed(2) ?? null,
        motivo: `Cancelación ${f.folio}.`,
        ref_tipo: 'nota_venta',
        ref_id: id,
        ref_partida_id: m.ref_partida_id,
        revierte_a: m.id,
        clave_idempotencia: `nv:cancelacion:${m.id}`,
        ocurrio_en: ahora.toISOString(),
      });
    const final = await this.tenant.db.notaVenta.update({
      where: { empresa_id_id: { empresa_id: f.empresa_id, id }, version: e.version },
      data: {
        estado: 'cancelada',
        cancelada_en: ahora,
        motivo_cancelacion: e.motivo_cancelacion,
        saldo: '0.00',
        actualizado_por: this.tenant.sesion.membresia_id,
      },
    });
    await this.recalcularSaldoCliente(f.cliente_id);
    return this.registrarEstado(final, auditoria);
  }
  private async copiarOrigen(
    cabecera: CabeceraOrigen,
    partidas: (CotizacionPartida | PedidoPartida)[],
    e: OrigenNotaEntrada,
    auditoria: DatosAuditoria,
  ) {
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const existente = await this.tenant.db.notaVenta.findFirst({
      where: {
        empresa_id,
        OR: [
          ...(cabecera.pedido_id ? [{ pedido_id: cabecera.pedido_id }] : []),
          ...(cabecera.cotizacion_id ? [{ cotizacion_id: cabecera.cotizacion_id }] : []),
        ],
      },
      select: { id: true },
    });
    if (existente)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'El documento ya tiene una nota de venta. Consulta la nota existente.',
      );
    if (!partidas.length)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'El documento de origen no tiene partidas.',
      );
    if (e.almacen_id) {
      const a = await this.tenant.db.$queryRaw<
        Array<{ id: string }>
      >`SELECT id FROM almacen WHERE empresa_id=${empresa_id}::uuid AND id=${e.almacen_id}::uuid AND activo AND eliminado_en IS NULL FOR SHARE`;
      if (!a.length) throw new NotFoundException();
    }
    const [reloj] = await this.tenant.db.$queryRaw<
      Array<{ hoy: string }>
    >`SELECT (now() AT TIME ZONE zona_horaria)::date::text hoy FROM empresa WHERE id=${empresa_id}::uuid`;
    if (!reloj) throw new NotFoundException();
    const f = await this.tenant.db.notaVenta.create({
      data: {
        ...cabecera,
        id: crearId(),
        empresa_id,
        folio: await this.folios.siguiente('nota_venta'),
        fecha_emision: new Date(reloj.hoy + 'T00:00:00Z'),
        condicion_pago: e.condicion_pago,
        almacen_id: e.almacen_id ?? null,
        creado_por: membresia_id,
        actualizado_por: membresia_id,
      },
    });
    await this.tenant.db.notaVentaPartida.createMany({
      data: partidas.map((p) => ({
        id: crearId(),
        empresa_id,
        nota_venta_id: f.id,
        pedido_partida_id: cabecera.pedido_id ? p.id : null,
        cotizacion_partida_id: 'cotizacion_partida_id' in p ? p.cotizacion_partida_id : p.id,
        orden: p.orden,
        producto_id: p.producto_id,
        descripcion: p.descripcion,
        unidad: p.unidad,
        cantidad: p.cantidad,
        precio_unitario: p.precio_unitario,
        precio_incluye_iva: p.precio_incluye_iva,
        descuento_pct: p.descuento_pct,
        impuesto_id: p.impuesto_id,
        tasa_impuesto: p.tasa_impuesto,
        exento: p.exento,
        importe: p.importe,
        impuesto_monto: p.impuesto_monto,
        total_partida: p.total_partida,
        creado_por: membresia_id,
        actualizado_por: membresia_id,
      })),
    });
    await this.bitacora.registrar(
      { accion: 'crear', entidad_tipo: 'nota_venta', entidad_id: f.id },
      auditoria,
    );
    return this.detalle(f);
  }
  async desdeCotizacion(id: string, entrada: OrigenNotaEntrada, auditoria: DatosAuditoria) {
    const e = origenNotaEntradaSchema.parse(entrada);
    await this.escritura();
    const d = await this.cotizaciones.paraPedido(id, e.version),
      f = d.cotizacion;
    const final = await this.copiarOrigen(
      {
        cliente_id: f.cliente_id,
        vendedor_id: f.vendedor_id,
        pedido_id: null,
        cotizacion_id: id,
        notas: f.condiciones,
        subtotal: f.subtotal,
        descuento_total: f.descuento_total,
        impuestos_total: f.impuestos_total,
        total: f.total,
      },
      d.partidas,
      e,
      auditoria,
    );
    await this.tenant.db.cotizacion.update({
      where: { empresa_id_id: { empresa_id: f.empresa_id, id }, version: e.version },
      data: { estado: 'convertida', actualizado_por: this.tenant.sesion.membresia_id },
    });
    await this.actividades.documento(
      f.cliente_id,
      'cotizacion',
      id,
      `Cotización ${f.folio} convertida a nota ${final.nota_venta.folio}.`,
    );
    await this.bitacora.registrar(
      { accion: 'actualizar', entidad_tipo: 'cotizacion', entidad_id: id },
      auditoria,
    );
    return final;
  }
  async desdePedido(id: string, entrada: OrigenNotaEntrada, auditoria: DatosAuditoria) {
    const e = origenNotaEntradaSchema.parse(entrada);
    await this.escritura();
    const d = await this.pedidos.paraNota(id, e.version),
      f = d.pedido;
    const final = await this.copiarOrigen(
      {
        cliente_id: f.cliente_id,
        vendedor_id: f.vendedor_id,
        pedido_id: id,
        cotizacion_id: f.cotizacion_id,
        notas: f.notas,
        subtotal: f.subtotal,
        descuento_total: f.descuento_total,
        impuestos_total: f.impuestos_total,
        total: f.total,
      },
      d.partidas,
      e,
      auditoria,
    );
    await this.tenant.db.pedido.update({
      where: { empresa_id_id: { empresa_id: f.empresa_id, id }, version: e.version },
      data: { actualizado_por: this.tenant.sesion.membresia_id },
    });
    await this.actividades.documento(
      f.cliente_id,
      'pedido',
      id,
      `Pedido ${f.folio} convertido a nota ${final.nota_venta.folio}.`,
    );
    await this.bitacora.registrar(
      { accion: 'actualizar', entidad_tipo: 'pedido', entidad_id: id },
      auditoria,
    );
    return final;
  }
}
