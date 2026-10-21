import { contactosPdf, partidasPdf } from '../documentos-venta/datos-pdf.js';
import { Injectable } from '@nestjs/common';
import { cotizacionPdfEntradaSchema } from 'shared/pdf';
import { TenantContext } from '../common/tenant-context.js';
import { DerechosService } from '../planes/derechos.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { generarPdfCotizacion } from '../documentos-venta/pdf-cotizacion.js';
import { CotizacionesService } from './cotizaciones.service.js';

@Injectable()
export class CotizacionPdfService {
  constructor(
    private readonly cotizaciones: CotizacionesService,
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
        'El plan no incluye cotizaciones en PDF.',
      );
    // Reutiliza autorización por rol, propiedad, cliente y estado de la suscripción.
    // Los bloqueos de lectura se conservan en la transacción de la petición.
    const d = await this.cotizaciones.consultar(id);
    const contactos = await contactosPdf(this.tenant, d.cotizacion.cliente_id);
    const c = d.cotizacion;
    const entrada = cotizacionPdfEntradaSchema.parse({
      ...contactos,
      cotizacion: {
        folio: c.folio,
        estado: c.estado,
        fecha_emision: c.fecha_emision,
        vigencia_hasta: c.vigencia_hasta,
        moneda: c.moneda,
        condiciones: c.condiciones,
        subtotal: c.subtotal,
        impuestos_total: c.impuestos_total,
        descuento_total: c.descuento_total,
        total: c.total,
      },
      partidas: partidasPdf(d.partidas),
    });
    const contenido = await generarPdfCotizacion(entrada);
    await this.bitacora.registrar(
      { accion: 'exportar', entidad_tipo: 'cotizacion', entidad_id: id },
      auditoria,
    );
    return { contenido, nombre: `${c.folio.replace(/[^A-Za-z0-9_-]/g, '_')}.pdf` };
  }
}
