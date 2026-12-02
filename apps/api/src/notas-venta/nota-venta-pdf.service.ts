import { contactosPdf, partidasPdf } from '../documentos-venta/datos-pdf.js';
import { Injectable } from '@nestjs/common';
import { notaVentaPdfEntradaSchema } from 'shared/pdf';
import { TenantContext } from '../common/tenant-context.js';
import { DerechosService } from '../planes/derechos.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { generarPdfNotaVenta } from '../documentos-venta/pdf-cotizacion.js';
import { NotasVentaService } from './notas-venta.service.js';

@Injectable()
export class NotaVentaPdfService {
  constructor(
    private readonly notasVenta: NotasVentaService,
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
        'El plan no incluye notas de venta en PDF.',
      );
    // Reutiliza autorización por rol, propiedad, cliente y estado de la suscripción.
    // Los bloqueos de lectura se conservan en la transacción de la petición.
    const d = await this.notasVenta.consultar(id);
    const contactos = await contactosPdf(this.tenant, d.nota_venta.cliente_id);
    const c = d.nota_venta;
    const entrada = notaVentaPdfEntradaSchema.parse({
      ...contactos,
      nota_venta: {
        folio: c.folio,
        moneda: c.moneda,
        estado: c.estado,
        fecha_emision: c.fecha_emision,
        fecha_vencimiento: c.fecha_vencimiento,
        condicion_pago: c.condicion_pago,
        total_pagado: c.total_pagado,
        saldo: c.saldo,
        estatus_cobro: c.estatus_cobro,
        subtotal: c.subtotal,
        impuestos_total: c.impuestos_total,
        descuento_total: c.descuento_total,
        total: c.total,
      },
      partidas: partidasPdf(d.partidas),
    });
    const contenido = await generarPdfNotaVenta(entrada);
    await this.bitacora.registrar(
      { accion: 'exportar', entidad_tipo: 'nota_venta', entidad_id: id },
      auditoria,
    );
    return { contenido, nombre: `${c.folio.replace(/[^A-Za-z0-9_-]/g, '_')}.pdf` };
  }
}
