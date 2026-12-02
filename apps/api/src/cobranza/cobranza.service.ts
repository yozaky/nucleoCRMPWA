import { Injectable } from '@nestjs/common';
import { cobranzaResumenSchema, cobranzaVencidasSchema, type CobranzaConsulta } from 'shared';
import { Prisma } from '../generated/prisma/client.js';
import { TenantContext } from '../common/tenant-context.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { PagosAccesoService } from '../pagos/pagos-acceso.service.js';
import { EstadoCuentaService, datosNotaCuenta } from './estado-cuenta.service.js';
const Decimal = Prisma.Decimal.clone({ precision: 40 });
@Injectable()
export class CobranzaService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly acceso: PagosAccesoService,
    private readonly cuenta: EstadoCuentaService,
    private readonly autorizacion: AutorizacionService,
  ) {}
  private async preparar(q: CobranzaConsulta) {
    await this.acceso.consultar();
    // Las escrituras de dinero toman este mismo bloqueo en modo exclusivo.
    await this.tenant.db
      .$queryRaw`SELECT id FROM empresa WHERE id=${this.tenant.sesion.empresa_id}::uuid FOR SHARE`;
    const cliente: Prisma.ClienteWhereInput = {
      ...(await this.acceso.filtroClientes()),
      ...(q.q
        ? {
            OR: [
              { nombre: { contains: q.q, mode: 'insensitive' } },
              { telefono: { contains: q.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const reloj = await this.cuenta.reloj();
    const moneda = q.moneda ?? reloj.moneda;
    const notas = { ...(await this.acceso.filtroNotas()), cliente: { is: cliente }, moneda };
    const pagos = {
      ...(await this.acceso.filtro()),
      cliente: { is: cliente },
      moneda,
      estado: 'aplicado',
    };
    return {
      cliente,
      notas,
      pagos,
      reloj,
      moneda,
      alcance: await this.autorizacion.alcance('cobranza.ver'),
    };
  }
  async resumen(q: CobranzaConsulta) {
    const p = await this.preparar(q),
      fecha = new Date(p.reloj.hoy + 'T00:00:00Z');
    const [notas, vencidas, pagos, clientes] = await Promise.all([
      this.tenant.db.notaVenta.groupBy({
        by: ['cliente_id'],
        where: { ...p.notas, saldo: { gt: 0 } },
        _sum: { saldo: true },
        _count: { _all: true },
      }),
      this.tenant.db.notaVenta.groupBy({
        by: ['cliente_id'],
        where: { ...p.notas, saldo: { gt: 0 }, fecha_vencimiento: { lt: fecha } },
        _sum: { saldo: true },
        _count: { _all: true },
      }),
      this.tenant.db.pago.groupBy({
        by: ['cliente_id'],
        where: p.pagos,
        _sum: { monto: true, monto_aplicado: true },
      }),
      this.tenant.db.cliente.findMany({
        where: { ...p.cliente, ...(q.cursor ? { id: { gt: q.cursor } } : {}) },
        orderBy: { id: 'asc' },
        take: q.limit + 1,
        select: { id: true, nombre: true, telefono: true },
      }),
    ]);
    const porNota = new Map(notas.map((n) => [n.cliente_id, n])),
      porVencida = new Map(vencidas.map((n) => [n.cliente_id, n])),
      porPago = new Map(
        pagos.map((n) => [
          n.cliente_id,
          new Decimal(n._sum.monto ?? 0).minus(n._sum.monto_aplicado ?? 0),
        ]),
      );
    const sumar = (valores: Array<{ _sum: { saldo: Prisma.Decimal | null } }>) =>
      valores.reduce((s, n) => s.plus(n._sum.saldo ?? 0), new Decimal(0));
    const pendiente = sumar(notas),
      vencido = sumar(vencidas),
      favor = [...porPago.values()].reduce((s, n) => s.plus(n), new Decimal(0));
    return cobranzaResumenSchema.parse({
      alcance: p.alcance,
      fecha_corte: p.reloj.hoy,
      zona_horaria: p.reloj.zona_horaria,
      moneda: p.moneda,
      total_notas_pendientes: pendiente.toFixed(2),
      total_vencido: vencido.toFixed(2),
      saldo_a_favor: favor.toFixed(2),
      saldo_clientes: pendiente.minus(favor).toFixed(2),
      datos: clientes.slice(0, q.limit).map((c) => ({
        ...c,
        saldo: new Decimal(porNota.get(c.id)?._sum.saldo ?? 0)
          .minus(porPago.get(c.id) ?? 0)
          .toFixed(2),
        saldo_vencido: new Decimal(porVencida.get(c.id)?._sum.saldo ?? 0).toFixed(2),
        notas_pendientes: porNota.get(c.id)?._count._all ?? 0,
        notas_vencidas: porVencida.get(c.id)?._count._all ?? 0,
      })),
      siguiente_cursor: clientes.length > q.limit ? clientes[q.limit - 1]?.id : null,
    });
  }
  async vencidas(q: CobranzaConsulta) {
    const p = await this.preparar(q);
    const filas = await this.tenant.db.notaVenta.findMany({
      where: {
        ...p.notas,
        saldo: { gt: 0 },
        fecha_vencimiento: { lt: new Date(p.reloj.hoy + 'T00:00:00Z') },
        ...(q.cursor ? { id: { gt: q.cursor } } : {}),
      },
      orderBy: { id: 'asc' },
      take: q.limit + 1,
      include: { cliente: { select: { nombre: true } } },
    });
    return cobranzaVencidasSchema.parse({
      alcance: p.alcance,
      fecha_corte: p.reloj.hoy,
      zona_horaria: p.reloj.zona_horaria,
      moneda: p.moneda,
      datos: filas.slice(0, q.limit).map((n) => ({
        ...datosNotaCuenta(n, p.reloj.hoy),
        cliente_id: n.cliente_id,
        cliente_nombre: n.cliente.nombre,
        dias_vencidos: Math.round(
          (Date.parse(p.reloj.hoy + 'T00:00:00Z') - (n.fecha_vencimiento?.getTime() ?? 0)) /
            86400000,
        ),
      })),
      siguiente_cursor: filas.length > q.limit ? filas[q.limit - 1]?.id : null,
    });
  }
}
