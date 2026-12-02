import { Injectable, NotFoundException } from '@nestjs/common';
import {
  estadoCuentaRespuestaSchema,
  monedaNegocioSchema,
  notaCuentaSchema,
  type EstadoCuentaConsulta,
} from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { PagosAccesoService } from '../pagos/pagos-acceso.service.js';
import { datosPago } from '../pagos/pago-respuesta.js';
import { Prisma, type NotaVenta } from '../generated/prisma/client.js';
const Decimal = Prisma.Decimal.clone({ precision: 40 });
export function datosNotaCuenta(n: NotaVenta, hoy: string) {
  if (!n.fecha_vencimiento) throw new NotFoundException();
  return notaCuentaSchema.parse({
    id: n.id,
    folio: n.folio,
    fecha_emision: n.fecha_emision.toISOString().slice(0, 10),
    fecha_vencimiento: n.fecha_vencimiento.toISOString().slice(0, 10),
    total: n.total.toFixed(2),
    total_pagado: n.total_pagado.toFixed(2),
    saldo: n.saldo.toFixed(2),
    estatus_cobro: n.saldo.isZero()
      ? 'pagada'
      : n.fecha_vencimiento.toISOString().slice(0, 10) < hoy
        ? 'vencida'
        : n.total_pagado.isZero()
          ? 'pendiente'
          : 'parcial',
  });
}
@Injectable()
export class EstadoCuentaService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly acceso: PagosAccesoService,
    private readonly autorizacion: AutorizacionService,
  ) {}
  async reloj() {
    const [f] = await this.tenant.db.$queryRaw<
      Array<{ hoy: string; zona_horaria: string; moneda: string }>
    >`SELECT (now() AT TIME ZONE zona_horaria)::date::text hoy,zona_horaria,moneda FROM empresa WHERE id=${this.tenant.sesion.empresa_id}::uuid`;
    if (!f) throw new NotFoundException();
    return { ...f, moneda: monedaNegocioSchema.parse(f.moneda) };
  }
  /** Los filtros de fechas afectan las filas; los importes siempre muestran el saldo vigente. */
  async consultar(id: string, q: EstadoCuentaConsulta) {
    const cliente = await this.acceso.cliente(id),
      reloj = await this.reloj();
    const moneda = q.moneda ?? reloj.moneda;
    const notasWhere = { ...(await this.acceso.filtroNotas()), cliente_id: id, moneda };
    const pagosWhere = { ...(await this.acceso.filtro()), cliente_id: id, moneda };
    const [totalNotas, totalPagos] = await Promise.all([
      this.tenant.db.notaVenta.aggregate({ where: notasWhere, _sum: { saldo: true } }),
      this.tenant.db.pago.aggregate({
        where: { ...pagosWhere, estado: 'aplicado' },
        _sum: { monto: true, monto_aplicado: true },
      }),
    ]);
    const saldoNotas = new Decimal(totalNotas._sum.saldo ?? 0),
      favor = new Decimal(totalPagos._sum.monto ?? 0).minus(totalPagos._sum.monto_aplicado ?? 0),
      saldo = saldoNotas.minus(favor).toFixed(2);
    const periodo =
      q.fecha_desde || q.fecha_hasta
        ? {
            ...(q.fecha_desde ? { gte: new Date(q.fecha_desde + 'T00:00:00Z') } : {}),
            ...(q.fecha_hasta ? { lte: new Date(q.fecha_hasta + 'T00:00:00Z') } : {}),
          }
        : undefined;
    const notas = await this.tenant.db.notaVenta.findMany({
      where: {
        ...notasWhere,
        ...(q.cursor_notas ? { id: { gt: q.cursor_notas } } : {}),
        ...(periodo ? { fecha_emision: periodo } : {}),
      },
      orderBy: { id: 'asc' },
      take: q.limit + 1,
    });
    const pagos = await this.tenant.db.pago.findMany({
      where: {
        ...pagosWhere,
        ...(q.cursor_pagos ? { id: { gt: q.cursor_pagos } } : {}),
        ...(periodo ? { fecha_pago: periodo } : {}),
      },
      orderBy: { id: 'asc' },
      take: q.limit + 1,
    });
    return estadoCuentaRespuestaSchema.parse({
      cliente: { id, nombre: cliente.nombre, telefono: cliente.telefono, saldo },
      alcance: await this.autorizacion.alcance('cobranza.ver'),
      fecha_corte: reloj.hoy,
      zona_horaria: reloj.zona_horaria,
      moneda,
      periodo: { fecha_desde: q.fecha_desde ?? null, fecha_hasta: q.fecha_hasta ?? null },
      saldo_actual: saldo,
      saldo_notas: saldoNotas.toFixed(2),
      saldo_a_favor: favor.toFixed(2),
      notas: notas.slice(0, q.limit).map((n) => datosNotaCuenta(n, reloj.hoy)),
      pagos: pagos.slice(0, q.limit).map((p) => datosPago(p, cliente.nombre)),
      siguiente_notas: notas.length > q.limit ? notas[q.limit - 1]?.id : null,
      siguiente_pagos: pagos.length > q.limit ? pagos[q.limit - 1]?.id : null,
    });
  }
}
