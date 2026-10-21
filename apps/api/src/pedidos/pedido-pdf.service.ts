import { contactosPdf, partidasPdf } from '../documentos-venta/datos-pdf.js';
import { Injectable } from '@nestjs/common';
import { pedidoPdfEntradaSchema } from 'shared/pdf';
import { TenantContext } from '../common/tenant-context.js';
import { DerechosService } from '../planes/derechos.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { generarPdfPedido } from '../documentos-venta/pdf-cotizacion.js';
import { PedidosService } from './pedidos.service.js';

@Injectable()
export class PedidoPdfService {
  constructor(
    private readonly pedidos: PedidosService,
    private readonly tenant: TenantContext,
    private readonly derechos: DerechosService,
    private readonly bitacora: BitacoraService,
  ) {}
  async generar(id: string, auditoria: DatosAuditoria) {
    const derechos = await this.derechos.vigentes();
    if (!derechos.capacidades.includes('cotizacion_pdf'))
      throw new ProblemException(
        403,
        'CAPACIDAD_NO_DISPONIBLE',
        'El plan no incluye pedidos en PDF.',
      );
    // Reutiliza autorización por rol, propiedad, cliente y estado de la suscripción.
    // Los bloqueos de lectura se conservan en la transacción de la petición.
    const d = await this.pedidos.consultar(id);
    const contactos = await contactosPdf(this.tenant, d.pedido.cliente_id);
    const c = d.pedido;
    const entrada = pedidoPdfEntradaSchema.parse({
      ...contactos,
      pedido: {
        folio: c.folio,
        estado: c.estado,
        fecha_pedido: c.fecha_pedido,
        entrega_estimada: c.entrega_estimada,
        moneda: c.moneda,
        subtotal: c.subtotal,
        impuestos_total: c.impuestos_total,
        descuento_total: c.descuento_total,
        total: c.total,
      },
      partidas: partidasPdf(d.partidas),
    });
    const contenido = await generarPdfPedido(entrada);
    await this.bitacora.registrar(
      { accion: 'exportar', entidad_tipo: 'pedido', entidad_id: id },
      auditoria,
    );
    return { contenido, nombre: `${c.folio.replace(/[^A-Za-z0-9_-]/g, '_')}.pdf` };
  }
}
