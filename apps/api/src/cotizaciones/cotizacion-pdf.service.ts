import { Injectable, NotFoundException } from '@nestjs/common';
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
    const d = await this.cotizaciones.consultar(id),
      empresa_id = this.tenant.sesion.empresa_id;
    const empresa = await this.tenant.db.empresa.findUnique({
      where: { id: empresa_id },
      select: {
        nombre_comercial: true,
        razon_social: true,
        rfc: true,
        telefono: true,
        correo: true,
      },
    });
    const cliente = await this.tenant.db.cliente.findUnique({
      where: { empresa_id_id: { empresa_id, id: d.cotizacion.cliente_id } },
      select: { nombre: true, razon_social: true, rfc: true },
    });
    if (!empresa || !cliente) throw new NotFoundException();
    const c = d.cotizacion;
    const entrada = cotizacionPdfEntradaSchema.parse({
      empresa: {
        nombre: empresa.nombre_comercial,
        razon_social: empresa.razon_social,
        rfc: empresa.rfc,
        telefono: empresa.telefono,
        correo: empresa.correo,
      },
      cliente,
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
      partidas: d.partidas.map((p) => ({
        descripcion: p.descripcion,
        unidad: p.unidad,
        cantidad: p.cantidad,
        precio_unitario: p.precio_unitario,
        precio_incluye_iva: p.precio_incluye_iva,
        descuento_pct: p.descuento_pct,
        tasa_impuesto: p.tasa_impuesto,
        exento: p.exento,
        importe: p.importe,
        impuesto_monto: p.impuesto_monto,
        total_partida: p.total_partida,
      })),
    });
    const contenido = await generarPdfCotizacion(entrada);
    await this.bitacora.registrar(
      { accion: 'exportar', entidad_tipo: 'cotizacion', entidad_id: id },
      auditoria,
    );
    return { contenido, nombre: `${c.folio.replace(/[^A-Za-z0-9_-]/g, '_')}.pdf` };
  }
}
