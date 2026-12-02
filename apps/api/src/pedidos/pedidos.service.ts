import { PartidasVentaService } from '../documentos-venta/partidas-venta.service.js';
import { CotizacionesService } from '../cotizaciones/cotizaciones.service.js';
import { ActividadesService } from '../crm/actividades.service.js';
import { Injectable, NotFoundException } from '@nestjs/common';
import {
  calcularTotales,
  pedidoConfirmarEntradaSchema,
  pedidoCancelarComandoSchema,
  pedidoSurtirEntradaSchema,
  cotizacionPedidoEntradaSchema,
  crearId,
  idSchema,
  pedidoCrearEntradaSchema,
  pedidoActualizarEntradaSchema,
  pedidoDetalleSchema,
  pedidosListaSchema,
  type PedidoCrearEntrada,
  type PedidoActualizarEntrada,
  type PedidosConsulta,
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
import { Prisma, type Pedido } from '../generated/prisma/client.js';
import { datosPedido, datosPedidoPartida } from './pedido-respuesta.js';
import {
  comprobarMonedaDocumento,
  monedaDeDocumentoNuevo,
} from '../documentos-venta/moneda-negocio.js';
type Cabecera = Omit<PedidoCrearEntrada, 'partidas'>;
const DecimalPedido = Prisma.Decimal.clone({ precision: 40 });
@Injectable()
export class PedidosService {
  constructor(
    private readonly cotizaciones: CotizacionesService,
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
    if (this.tenant.sesion.rol === 'caja_almacen')
      throw new ProblemException(403, 'SIN_PERMISO', 'Tu rol no permite consultar pedidos.');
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
    } satisfies Prisma.PedidoWhereInput;
  }
  private async escritura() {
    await this.tenant.db
      .$queryRaw`SELECT id FROM usuario WHERE id=${this.tenant.sesion.usuario_id}::uuid FOR KEY SHARE`;
    await this.limites.bloquearEmpresa();
    await this.membresias.canActivate();
    await this.autorizacion.exigir('ventas.cotizar', 'ventas.ver', 'clientes.ver');
    const d = await this.derechos.vigentes();
    if (!d.capacidades.includes('ventas'))
      throw new ProblemException(403, 'CAPACIDAD_NO_DISPONIBLE', 'El plan no incluye ventas.');
    if (d.modo !== 'escritura')
      throw new ProblemException(403, 'SIN_PERMISO', 'La suscripción no permite guardar pedidos.');
  }
  private async obtener(id: string, escritura = false) {
    const referencia = await this.tenant.db.pedido.findFirst({
      where: { ...(await this.filtro()), id },
      select: { cliente_id: true },
    });
    if (!referencia) throw new NotFoundException();
    await this.clientes.autorizarConsulta(referencia.cliente_id);
    const empresa = this.tenant.sesion.empresa_id;
    if (escritura)
      await this.tenant.db
        .$queryRaw`SELECT id FROM pedido WHERE empresa_id=${empresa}::uuid AND id=${id}::uuid FOR UPDATE`;
    else
      await this.tenant.db
        .$queryRaw`SELECT id FROM pedido WHERE empresa_id=${empresa}::uuid AND id=${id}::uuid FOR SHARE`;
    const f = await this.tenant.db.pedido.findFirst({
      where: { ...(await this.filtro()), id },
    });
    if (!f) throw new NotFoundException();
    if (f.cliente_id !== referencia.cliente_id)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'El pedido cambió de cliente. Vuelve a abrirla.',
      );
    return f;
  }
  async listar(c: PedidosConsulta) {
    const where = await this.filtro();
    if (c.cliente_id) await this.clientes.autorizarConsulta(c.cliente_id);
    const filas = await this.tenant.db.pedido.findMany({
      where: {
        AND: [
          where,
          c.cursor ? { id: { gt: c.cursor } } : {},
          c.cliente_id ? { cliente_id: c.cliente_id } : {},
          c.estado ? { estado: c.estado } : {},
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
      .map(({ cliente, ...f }) => ({ ...datosPedido(f), cliente_nombre: cliente.nombre }));
    return pedidosListaSchema.parse({
      datos,
      siguiente_cursor: filas.length > c.limit ? (datos.at(-1)?.id ?? null) : null,
    });
  }
  async consultar(id: string) {
    return this.detalle(await this.obtener(id));
  }
  /** Revalida escritura y autor incluso al repetir una confirmación de sync. */
  async paraSync(id: string) {
    await this.escritura();
    const f = await this.obtener(id, true);
    if (f.creado_por !== this.tenant.sesion.membresia_id)
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'Solo quien creó el pedido puede sincronizar su borrador.',
      );
    return this.detalle(f);
  }
  async paraNota(id: string, version: number) {
    await this.escritura();
    const f = await this.obtener(id, true);
    this.comprobarVersion(f, version);
    if (!['confirmado', 'parcial', 'surtido'].includes(f.estado))
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Solo puedes convertir pedidos confirmados, parciales o surtidos.',
      );
    return this.detalle(f);
  }
  private async detalle(f: Pedido) {
    const cliente = await this.tenant.db.cliente.findUnique({
      where: { empresa_id_id: { empresa_id: f.empresa_id, id: f.cliente_id } },
      select: { nombre: true },
    });
    if (!cliente) throw new NotFoundException();
    const filas = await this.tenant.db.pedidoPartida.findMany({
      where: { empresa_id: f.empresa_id, pedido_id: f.id, eliminado_en: null },
      orderBy: [{ orden: 'asc' }, { id: 'asc' }],
      take: 101,
    });
    return pedidoDetalleSchema.parse({
      nota_venta_id:
        (
          await this.tenant.db.notaVenta.findFirst({
            where: { empresa_id: f.empresa_id, pedido_id: f.id },
            select: { id: true },
          })
        )?.id ?? null,
      pedido: datosPedido(f),
      cliente_nombre: cliente.nombre,
      partidas: filas.map(datosPedidoPartida),
    });
  }
  private async referencias(e: Cabecera) {
    await this.clientes.autorizarConsulta(e.cliente_id);
    const alcance = await this.autorizacion.alcance('ventas.cotizar');
    if (alcance === 'propios' && e.vendedor_id !== this.tenant.sesion.membresia_id)
      throw new ProblemException(403, 'SIN_PERMISO', 'Solo puedes preparar pedidos a tu nombre.');
    await this.personas.responsable(e.vendedor_id ?? null, alcance);
    if (e.direccion_entrega_id) {
      const d = await this.tenant.db.direccion.findFirst({
        where: {
          empresa_id: this.tenant.sesion.empresa_id,
          id: e.direccion_entrega_id,
          cliente_id: e.cliente_id,
          eliminado_en: null,
        },
      });
      if (!d) throw new NotFoundException();
    }
  }
  private cabecera(e: Cabecera) {
    if (e.entrega_estimada && e.entrega_estimada < e.fecha_pedido)
      throw new ProblemException(
        400,
        'VALIDACION',
        'La entrega debe ser igual o posterior a la fecha del pedido.',
      );
    return {
      cliente_id: e.cliente_id,
      vendedor_id: e.vendedor_id ?? null,
      fecha_pedido: new Date(e.fecha_pedido + 'T00:00:00Z'),
      entrega_estimada: e.entrega_estimada ? new Date(e.entrega_estimada + 'T00:00:00Z') : null,
      notas: e.notas ?? null,
      direccion_entrega_id: e.direccion_entrega_id ?? null,
    };
  }
  private partidas(entradas: PedidoCrearEntrada['partidas']) {
    return this.preparador.preparar(entradas);
  }
  private guardarPartidas(id: string, partidas: Awaited<ReturnType<PedidosService['partidas']>>) {
    const { empresa_id, membresia_id } = this.tenant.sesion;
    return this.tenant.db.pedidoPartida.createMany({
      data: partidas.map((p) => ({
        ...p,
        id: crearId(),
        empresa_id,
        pedido_id: id,
        creado_por: membresia_id,
        actualizado_por: membresia_id,
      })),
    });
  }
  async crear(
    entrada: PedidoCrearEntrada,
    auditoria: DatosAuditoria,
    id = crearId(),
    desdeSync = false,
  ) {
    const e = pedidoCrearEntradaSchema.parse(entrada);
    idSchema.parse(id);
    await this.escritura();
    const moneda = await monedaDeDocumentoNuevo(this.tenant, e.moneda);
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const cabecera = {
      ...e,
      vendedor_id: e.vendedor_id === undefined ? membresia_id : e.vendedor_id,
    };
    await this.referencias(cabecera);
    const partidas = await this.partidas(e.partidas),
      totales = calcularTotales(partidas);
    const f = await this.tenant.db.pedido.create({
      data: {
        ...this.cabecera(cabecera),
        ...totales,
        moneda,
        id,
        empresa_id,
        folio: await this.folios.siguiente('pedido'),
        folio_local: desdeSync ? 'Borrador local' : null,
        creado_por: membresia_id,
        actualizado_por: membresia_id,
      },
    });
    await this.guardarPartidas(f.id, partidas);
    await this.bitacora.registrar(
      { accion: 'crear', entidad_tipo: 'pedido', entidad_id: f.id },
      auditoria,
    );
    return this.detalle(f);
  }
  async actualizar(id: string, entrada: PedidoActualizarEntrada, auditoria: DatosAuditoria) {
    const e = pedidoActualizarEntradaSchema.parse(entrada);
    await this.escritura();
    const f = await this.obtener(id, true);
    comprobarMonedaDocumento(f.moneda, e.moneda);
    if (f.estado !== 'borrador')
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Solo puedes editar un pedido en borrador.',
      );
    if (f.creado_por !== this.tenant.sesion.membresia_id)
      throw new ProblemException(403, 'SIN_PERMISO', 'Solo quien creó el borrador puede editarlo.');
    if (f.version !== e.version)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'El pedido cambió. Actualiza antes de guardar.',
      );
    const anterior = datosPedido(f);
    const cabecera = {
      cliente_id: e.cliente_id ?? f.cliente_id,
      vendedor_id: e.vendedor_id === undefined ? f.vendedor_id : e.vendedor_id,
      fecha_pedido: e.fecha_pedido ?? anterior.fecha_pedido,
      notas: e.notas === undefined ? f.notas : e.notas,
      direccion_entrega_id:
        e.direccion_entrega_id === undefined ? f.direccion_entrega_id : e.direccion_entrega_id,
      entrega_estimada:
        e.entrega_estimada === undefined ? anterior.entrega_estimada : e.entrega_estimada,
    };
    await this.referencias(cabecera);
    const partidas = e.partidas ? await this.partidas(e.partidas) : null;
    const final = await this.tenant.db.pedido.update({
      where: { empresa_id_id: { empresa_id: f.empresa_id, id: f.id }, version: f.version },
      data: {
        ...this.cabecera(cabecera),
        ...(partidas ? calcularTotales(partidas) : {}),
        actualizado_por: this.tenant.sesion.membresia_id,
      },
    });
    if (partidas) {
      await this.tenant.db.pedidoPartida.updateMany({
        where: { empresa_id: f.empresa_id, pedido_id: id, eliminado_en: null },
        data: { eliminado_en: new Date(), actualizado_por: this.tenant.sesion.membresia_id },
      });
      await this.guardarPartidas(id, partidas);
    }
    await this.bitacora.registrar(
      { accion: 'actualizar', entidad_tipo: 'pedido', entidad_id: id },
      auditoria,
    );
    return this.detalle(final);
  }
  private comprobarVersion(f: Pedido, version: number) {
    if (f.version !== version)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'El pedido cambió. Actualiza antes de continuar.',
      );
  }
  private async registrarEstado(f: Pedido, auditoria: DatosAuditoria) {
    await this.actividades.documento(
      f.cliente_id,
      'pedido',
      f.id,
      `Pedido ${f.folio}: ${f.estado}.`,
    );
    await this.bitacora.registrar(
      { accion: 'actualizar', entidad_tipo: 'pedido', entidad_id: f.id },
      auditoria,
    );
    return this.detalle(f);
  }
  async confirmar(id: string, entrada: { version: number }, auditoria: DatosAuditoria) {
    const e = pedidoConfirmarEntradaSchema.parse(entrada);
    await this.escritura();
    const f = await this.obtener(id, true);
    this.comprobarVersion(f, e.version);
    if (f.estado !== 'borrador')
      throw new ProblemException(409, 'ESTADO_INVALIDO', 'Solo puedes confirmar un borrador.');
    if (f.creado_por !== this.tenant.sesion.membresia_id)
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'Solo quien creó el borrador puede confirmarlo.',
      );
    const d = await this.detalle(f),
      totales = calcularTotales(d.partidas);
    if (
      !d.partidas.length ||
      Object.entries(totales).some(([k, v]) => d.pedido[k as keyof typeof totales] !== v)
    )
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Revisa las partidas y sus totales antes de confirmar.',
      );
    const final = await this.tenant.db.pedido.update({
      where: { empresa_id_id: { empresa_id: f.empresa_id, id }, version: e.version },
      data: { estado: 'confirmado', actualizado_por: this.tenant.sesion.membresia_id },
    });
    return this.registrarEstado(final, auditoria);
  }
  async cancelar(
    id: string,
    entrada: { version: number; motivo: string },
    auditoria: DatosAuditoria,
  ) {
    const e = pedidoCancelarComandoSchema.parse(entrada);
    await this.escritura();
    await this.autorizacion.exigir('ventas.cancelar');
    if (
      await this.tenant.db.notaVenta.findFirst({
        where: {
          empresa_id: this.tenant.sesion.empresa_id,
          pedido_id: id,
          estado: { not: 'cancelada' },
        },
        select: { id: true },
      })
    )
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'El pedido ya tiene una nota de venta activa. Revisa la nota antes de cancelar.',
      );
    const f = await this.obtener(id, true);
    this.comprobarVersion(f, e.version);
    const surtida = await this.tenant.db.pedidoPartida.findFirst({
      where: { empresa_id: f.empresa_id, pedido_id: id, cantidad_surtida: { gt: 0 } },
    });
    if (!['borrador', 'confirmado'].includes(f.estado) || surtida)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Solo puedes cancelar pedidos sin surtidos.',
      );
    const final = await this.tenant.db.pedido.update({
      where: { empresa_id_id: { empresa_id: f.empresa_id, id }, version: e.version },
      data: {
        estado: 'cancelado',
        cancelado_en: new Date(),
        motivo_cancelacion: e.motivo,
        actualizado_por: this.tenant.sesion.membresia_id,
      },
    });
    return this.registrarEstado(final, auditoria);
  }
  async surtir(
    id: string,
    entrada: { version: number; partidas: { pedido_partida_id: string; cantidad: string }[] },
    auditoria: DatosAuditoria,
  ) {
    const e = pedidoSurtirEntradaSchema.parse(entrada);
    await this.escritura();
    const f = await this.obtener(id, true);
    this.comprobarVersion(f, e.version);
    if (!['confirmado', 'parcial'].includes(f.estado))
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Solo puedes surtir pedidos confirmados o parciales.',
      );
    const filas = await this.tenant.db.pedidoPartida.findMany({
      where: { empresa_id: f.empresa_id, pedido_id: id, eliminado_en: null },
    });
    for (const movimiento of e.partidas) {
      const p = filas.find((p) => p.id === movimiento.pedido_partida_id);
      if (!p) throw new NotFoundException();
      const cantidad = new DecimalPedido(p.cantidad_surtida.toString()).plus(movimiento.cantidad);
      if (cantidad.gt(p.cantidad.toString()))
        throw new ProblemException(
          409,
          'ESTADO_INVALIDO',
          'La cantidad a surtir supera lo pendiente de la partida.',
        );
      await this.tenant.db.pedidoPartida.update({
        where: { empresa_id_id: { empresa_id: f.empresa_id, id: p.id } },
        data: {
          cantidad_surtida: cantidad.toFixed(3),
          actualizado_por: this.tenant.sesion.membresia_id,
        },
      });
    }
    const pendientes = await this.tenant.db.$queryRaw<
      Array<{ id: string }>
    >`SELECT id FROM pedido_partida WHERE empresa_id=${f.empresa_id}::uuid AND pedido_id=${id}::uuid AND eliminado_en IS NULL AND cantidad_surtida<cantidad LIMIT 1`;
    const final = await this.tenant.db.pedido.update({
      where: { empresa_id_id: { empresa_id: f.empresa_id, id }, version: e.version },
      data: {
        estado: pendientes.length ? 'parcial' : 'surtido',
        actualizado_por: this.tenant.sesion.membresia_id,
      },
    });
    return this.registrarEstado(final, auditoria);
  }
  async desdeCotizacion(
    id: string,
    entrada: { version: number; destino: 'pedido' },
    auditoria: DatosAuditoria,
  ) {
    const e = cotizacionPedidoEntradaSchema.parse(entrada);
    await this.escritura();
    const d = await this.cotizaciones.paraPedido(id, e.version),
      c = d.cotizacion;
    if (!d.partidas.length)
      throw new ProblemException(409, 'ESTADO_INVALIDO', 'La cotización no tiene partidas.');
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const [reloj] = await this.tenant.db.$queryRaw<
      Array<{ hoy: Date }>
    >`SELECT (now() AT TIME ZONE zona_horaria)::date hoy FROM empresa WHERE id=${empresa_id}::uuid`;
    if (!reloj) throw new NotFoundException();
    const p = await this.tenant.db.pedido.create({
      data: {
        id: crearId(),
        empresa_id,
        folio: await this.folios.siguiente('pedido'),
        cliente_id: c.cliente_id,
        moneda: c.moneda,
        vendedor_id: c.vendedor_id,
        cotizacion_id: id,
        fecha_pedido: reloj.hoy,
        subtotal: c.subtotal,
        impuestos_total: c.impuestos_total,
        descuento_total: c.descuento_total,
        total: c.total,
        notas: c.condiciones,
        creado_por: membresia_id,
        actualizado_por: membresia_id,
      },
    });
    await this.tenant.db.pedidoPartida.createMany({
      data: d.partidas.map((linea) => ({
        id: crearId(),
        empresa_id,
        pedido_id: p.id,
        cotizacion_partida_id: linea.id,
        orden: linea.orden,
        producto_id: linea.producto_id,
        descripcion: linea.descripcion,
        unidad: linea.unidad,
        cantidad: linea.cantidad,
        precio_unitario: linea.precio_unitario,
        precio_incluye_iva: linea.precio_incluye_iva,
        descuento_pct: linea.descuento_pct,
        impuesto_id: linea.impuesto_id,
        tasa_impuesto: linea.tasa_impuesto,
        exento: linea.exento,
        importe: linea.importe,
        impuesto_monto: linea.impuesto_monto,
        total_partida: linea.total_partida,
        creado_por: membresia_id,
        actualizado_por: membresia_id,
      })),
    });

    const final = await this.tenant.db.pedido.update({
      where: { empresa_id_id: { empresa_id, id: p.id } },
      data: { estado: 'confirmado', actualizado_por: membresia_id },
    });
    await this.tenant.db.cotizacion.update({
      where: { empresa_id_id: { empresa_id, id }, version: e.version },
      data: { estado: 'convertida', actualizado_por: membresia_id },
    });
    await this.actividades.documento(
      c.cliente_id,
      'cotizacion',
      id,
      `Cotización ${c.folio} convertida al pedido ${final.folio}.`,
    );
    await this.bitacora.registrar(
      { accion: 'actualizar', entidad_tipo: 'cotizacion', entidad_id: id },
      auditoria,
    );
    await this.bitacora.registrar(
      { accion: 'crear', entidad_tipo: 'pedido', entidad_id: final.id },
      auditoria,
    );
    return this.registrarEstado(final, auditoria);
  }
}
