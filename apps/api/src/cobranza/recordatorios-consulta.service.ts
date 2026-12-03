import { Injectable } from '@nestjs/common';
import { recordatoriosCobroListaSchema, type RecordatoriosCobroConsulta } from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { PagosAccesoService } from '../pagos/pagos-acceso.service.js';
import { EstadoCuentaService } from './estado-cuenta.service.js';
import { mensajeRecordatorio } from './mensaje-recordatorio.js';
import { datosRecordatorio } from './recordatorio-respuesta.js';
@Injectable()
export class RecordatoriosConsultaService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly acceso: PagosAccesoService,
    private readonly autorizacion: AutorizacionService,
    private readonly cuenta: EstadoCuentaService,
  ) {}
  async listar(q: RecordatoriosCobroConsulta) {
    await this.acceso.consultar();
    const empresa_id = this.tenant.sesion.empresa_id;
    await this.tenant.db.$queryRaw`SELECT id FROM empresa WHERE id=${empresa_id}::uuid FOR SHARE`;
    const fecha = q.fecha ?? (await this.cuenta.reloj()).hoy;
    const empresa = await this.tenant.db.empresa.findUniqueOrThrow({
      where: { id: empresa_id },
      select: { nombre_comercial: true },
    });
    const plantilla = await this.tenant.db.plantillaMensaje.findFirst({
      where: { empresa_id, clave: 'cobro', canal: 'whatsapp', activa: true, eliminado_en: null },
      select: { texto: true, activa: true, eliminado_en: true },
    });
    if (!plantilla)
      return recordatoriosCobroListaSchema.parse({ fecha, datos: [], siguiente_cursor: null });
    const perfil = await this.autorizacion.perfil(),
      puedeContactar = perfil.permisos.some((p) => p.clave === 'cobranza.cobrar');
    const filas = await this.tenant.db.recordatorioCobro.findMany({
      where: {
        empresa_id,
        eliminado_en: null,
        programado_para: new Date(fecha + 'T00:00:00Z'),
        estado: q.estado ?? { in: ['pendiente', 'notificado'] },
        ...(q.cursor ? { id: { gt: q.cursor } } : {}),
        cliente: { is: { ...(await this.acceso.filtroClientes()), acepta_contacto: true } },
        nota_venta: { is: { ...(await this.acceso.filtroNotas()), saldo: { gt: 0 } } },
        ...(q.q
          ? {
              OR: [
                { cliente: { is: { nombre: { contains: q.q, mode: 'insensitive' } } } },
                { nota_venta: { is: { folio: { contains: q.q, mode: 'insensitive' } } } },
              ],
            }
          : {}),
      },
      orderBy: { id: 'asc' },
      take: q.limit + 1,
      include: {
        cliente: {
          select: {
            nombre: true,
            acepta_contacto: true,
            bloqueado_en: true,
            anonimizado_en: true,
            eliminado_en: true,
            telefono: true,
            whatsapp: true,
          },
        },
        nota_venta: {
          select: { folio: true, estado: true, saldo: true, moneda: true, fecha_vencimiento: true },
        },
      },
    });
    const datos = [];
    for (const fila of filas.slice(0, q.limit)) {
      const { nota_venta, cliente, ...recordatorio } = fila;
      if (!nota_venta.fecha_vencimiento) continue;
      const vencimiento = nota_venta.fecha_vencimiento.toISOString().slice(0, 10),
        mensaje = mensajeRecordatorio(
          cliente,
          { ...nota_venta, saldo: nota_venta.saldo.toFixed(2), fecha_vencimiento: vencimiento },
          empresa.nombre_comercial,
          plantilla,
        );
      if (!mensaje) continue;
      datos.push({
        ...datosRecordatorio(recordatorio),
        cliente_nombre: cliente.nombre,
        nota_folio: nota_venta.folio,
        saldo: nota_venta.saldo.toFixed(2),
        moneda: nota_venta.moneda,
        fecha_vencimiento: vencimiento,
        mensaje_sugerido: mensaje.texto,
        enlace_whatsapp: puedeContactar ? mensaje.enlace_whatsapp : null,
      });
    }
    return recordatoriosCobroListaSchema.parse({
      fecha,
      datos,
      siguiente_cursor: filas.length > q.limit ? (filas[q.limit - 1]?.id ?? null) : null,
    });
  }
}
