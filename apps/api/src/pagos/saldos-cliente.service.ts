import { Injectable, NotFoundException } from '@nestjs/common';
import { calcularSaldoCliente, calcularSaldoNota } from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { monedaDelNegocio } from '../documentos-venta/moneda-negocio.js';

/** El llamador bloquea primero empresa, cliente y notas en orden por id. */
@Injectable()
export class SaldosClienteService {
  constructor(private readonly tenant: TenantContext) {}
  async notas(ids: readonly string[]) {
    const empresa_id = this.tenant.sesion.empresa_id;
    const empresa = await this.tenant.db.empresa.findUniqueOrThrow({
      where: { id: empresa_id },
      select: { zona_horaria: true },
    });
    const hoy = new Intl.DateTimeFormat('en-CA', {
      timeZone: empresa.zona_horaria,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    for (const id of [...ids].sort()) {
      const nota = await this.tenant.db.notaVenta.findUnique({
        where: { empresa_id_id: { empresa_id, id } },
      });
      if (!nota || nota.estado !== 'emitida' || !nota.fecha_vencimiento)
        throw new NotFoundException();
      const aplicaciones = await this.tenant.db.pagoAplicacion.findMany({
        where: {
          empresa_id,
          nota_venta_id: id,
          pago: { is: { estado: 'aplicado', eliminado_en: null } },
        },
        select: { monto_aplicado: true },
      });
      const saldo = calcularSaldoNota({
        total: nota.total.toFixed(2),
        aplicaciones: aplicaciones.map((a) => a.monto_aplicado.toFixed(2)),
        fecha_vencimiento: nota.fecha_vencimiento.toISOString().slice(0, 10),
        hoy,
      });
      await this.tenant.db.notaVenta.update({
        where: { empresa_id_id: { empresa_id, id } },
        data: { ...saldo, actualizado_por: this.tenant.sesion.membresia_id },
      });
    }
  }
  async cliente(cliente_id: string) {
    const empresa_id = this.tenant.sesion.empresa_id;
    const moneda = await monedaDelNegocio(this.tenant);
    const notas = await this.tenant.db.notaVenta.findMany({
      where: { empresa_id, cliente_id, moneda, estado: 'emitida', eliminado_en: null },
      select: { saldo: true },
    });
    const pagos = await this.tenant.db.pago.findMany({
      where: { empresa_id, cliente_id, moneda, estado: 'aplicado', eliminado_en: null },
      select: { monto: true, monto_aplicado: true },
    });
    let saldo: string;
    try {
      saldo = calcularSaldoCliente(
        notas.map((n) => n.saldo.toFixed(2)),
        pagos.map((p) => p.monto.minus(p.monto_aplicado).toFixed(2)),
      );
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'El saldo del cliente excedería el máximo permitido.',
      );
    }
    await this.tenant.db.cliente.update({
      where: { empresa_id_id: { empresa_id, id: cliente_id } },
      data: { saldo_cache: saldo, actualizado_por: this.tenant.sesion.membresia_id },
    });
  }
}
