import { Injectable, NotFoundException } from '@nestjs/common';
import {
  clienteCobranzaSchema,
  clientesCobranzaListaSchema,
  metodosPagoListaSchema,
  pagoDetalleSchema,
  pagosListaSchema,
  type PagosConsulta,
  type clientesCobranzaConsultaSchema,
} from 'shared';
import type { z } from 'zod';
import { TenantContext } from '../common/tenant-context.js';
import { PagosAccesoService } from './pagos-acceso.service.js';
import { datosPago, datosAplicacionPago } from './pago-respuesta.js';
import { clavePagoSchema } from './clave-pago.js';
import { ProblemException } from '../common/problem-details.filter.js';
@Injectable()
export class PagosConsultaService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly acceso: PagosAccesoService,
  ) {}
  /** Solo lectura: espera las escrituras de la empresa antes de buscar el recibo. */
  async comprobar(clave: unknown) {
    const r = clavePagoSchema.safeParse(clave);
    if (!r.success)
      throw new ProblemException(
        400,
        'VALIDACION',
        'Envía Idempotency-Key con la clave del intento de pago.',
      );
    await this.acceso.consultar();
    const empresa_id = this.tenant.sesion.empresa_id;
    await this.tenant.db.$queryRaw`SELECT id FROM empresa WHERE id=${empresa_id}::uuid FOR SHARE`;
    const f = await this.tenant.db.pago.findUnique({
      where: { empresa_id_clave_idempotencia: { empresa_id, clave_idempotencia: r.data } },
      select: { id: true },
    });
    if (!f) throw new NotFoundException();
    return this.consultar(f.id);
  }
  async listar(q: PagosConsulta) {
    const where = await this.acceso.filtro();
    if (q.cliente_id) await this.acceso.cliente(q.cliente_id);
    const filas = await this.tenant.db.pago.findMany({
      where: {
        AND: [
          where,
          q.cursor ? { id: { gt: q.cursor } } : {},
          q.cliente_id ? { cliente_id: q.cliente_id } : {},
          q.estado ? { estado: q.estado } : {},
          q.fecha_desde || q.fecha_hasta
            ? {
                fecha_pago: {
                  ...(q.fecha_desde ? { gte: new Date(q.fecha_desde + 'T00:00:00Z') } : {}),
                  ...(q.fecha_hasta ? { lte: new Date(q.fecha_hasta + 'T00:00:00Z') } : {}),
                },
              }
            : {},
          q.q
            ? {
                OR: [
                  { folio_recibo: { contains: q.q, mode: 'insensitive' } },
                  { referencia: { contains: q.q, mode: 'insensitive' } },
                  { cliente: { is: { nombre: { contains: q.q, mode: 'insensitive' } } } },
                ],
              }
            : {},
        ],
      },
      orderBy: { id: 'asc' },
      take: q.limit + 1,
      include: { cliente: { select: { nombre: true } } },
    });
    const datos = filas.slice(0, q.limit).map(({ cliente, ...f }) => datosPago(f, cliente.nombre));
    return pagosListaSchema.parse({
      datos,
      siguiente_cursor: filas.length > q.limit ? datos.at(-1)?.id : null,
    });
  }
  async consultar(id: string) {
    const where = { ...(await this.acceso.filtro()), id };
    const referencia = await this.tenant.db.pago.findFirst({ where, select: { cliente_id: true } });
    if (!referencia) throw new NotFoundException();
    const cliente = await this.acceso.cliente(referencia.cliente_id),
      empresa = this.tenant.sesion.empresa_id;
    await this.tenant.db
      .$queryRaw`SELECT id FROM pago WHERE empresa_id=${empresa}::uuid AND id=${id}::uuid FOR SHARE`;
    const f = await this.tenant.db.pago.findFirst({ where });
    if (!f) throw new NotFoundException();
    const aplicaciones = await this.tenant.db.pagoAplicacion.findMany({
      where: { empresa_id: empresa, pago_id: id },
      orderBy: { id: 'asc' },
      take: 101,
      include: { nota_venta: { select: { folio: true } } },
    });
    return pagoDetalleSchema.parse({
      pago: datosPago(f, cliente.nombre),
      aplicaciones: aplicaciones.map(({ nota_venta, ...a }) =>
        datosAplicacionPago(a, nota_venta.folio),
      ),
    });
  }
  async clientes(q: z.infer<typeof clientesCobranzaConsultaSchema>) {
    const filas = await this.tenant.db.cliente.findMany({
      where: {
        AND: [
          await this.acceso.filtroClientes(),
          q.cursor ? { id: { gt: q.cursor } } : {},
          q.q
            ? {
                OR: [
                  { nombre: { contains: q.q, mode: 'insensitive' } },
                  { telefono: { contains: q.q, mode: 'insensitive' } },
                ],
              }
            : {},
        ],
      },
      orderBy: { id: 'asc' },
      take: q.limit + 1,
      select: { id: true, nombre: true, telefono: true, saldo_cache: true },
    });
    const datos = filas.slice(0, q.limit).map((c) =>
      clienteCobranzaSchema.parse({
        id: c.id,
        nombre: c.nombre,
        telefono: c.telefono,
        saldo: c.saldo_cache.toFixed(2),
      }),
    );
    return clientesCobranzaListaSchema.parse({
      datos,
      siguiente_cursor: filas.length > q.limit ? datos.at(-1)?.id : null,
    });
  }
  async metodos() {
    await this.acceso.consultar();
    const filas = await this.tenant.db.metodoPago.findMany({ orderBy: { clave: 'asc' } });
    return metodosPagoListaSchema.parse({ datos: filas });
  }
}
