import { Injectable, NotFoundException } from '@nestjs/common';
import { cotizacionWhatsappSchema, enlaceWhatsApp, formatearImporte } from 'shared';
import { CotizacionesService } from './cotizaciones.service.js';
import { TenantContext } from '../common/tenant-context.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { DerechosService } from '../planes/derechos.service.js';
import { ProblemException } from '../common/problem-details.filter.js';

/** Prepara un enlace privado; no envía mensajes ni cambia el estado del documento. */
@Injectable()
export class CotizacionWhatsappService {
  constructor(
    private readonly cotizaciones: CotizacionesService,
    private readonly tenant: TenantContext,
    private readonly autorizacion: AutorizacionService,
    private readonly derechos: DerechosService,
  ) {}
  async preparar(id: string, version: number) {
    await this.autorizacion.exigir(
      'ventas.ver',
      'ventas.cotizar',
      'clientes.ver',
      'clientes.editar',
    );
    const derechos = await this.derechos.vigentes();
    if (!derechos.capacidades.includes('ventas'))
      throw new ProblemException(403, 'CAPACIDAD_NO_DISPONIBLE', 'El plan no incluye ventas.');
    if (derechos.modo !== 'escritura')
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'La suscripción solo permite consultar documentos.',
      );
    // Consultar bloquea documento y cliente: el contacto no cambia durante esta petición.
    const detalle = await this.cotizaciones.consultar(id);
    if (detalle.cotizacion.version !== version)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'La cotización cambió. Actualízala antes de preparar el mensaje.',
      );
    const cliente = await this.tenant.db.cliente.findFirst({
      where: {
        empresa_id: this.tenant.sesion.empresa_id,
        id: detalle.cotizacion.cliente_id,
        eliminado_en: null,
        bloqueado_en: null,
        anonimizado_en: null,
      },
      select: { acepta_contacto: true, whatsapp: true },
    });
    if (!cliente) throw new NotFoundException();
    if (!cliente.acepta_contacto)
      return cotizacionWhatsappSchema.parse({ estado: 'sin_consentimiento' });
    if (!cliente.whatsapp) return cotizacionWhatsappSchema.parse({ estado: 'sin_numero' });
    const texto = `Te comparto la cotización ${detalle.cotizacion.folio} por ${formatearImporte(detalle.cotizacion.total)} MXN.`;
    let enlace: string;
    try {
      enlace = enlaceWhatsApp(cliente.whatsapp, texto);
    } catch {
      return cotizacionWhatsappSchema.parse({ estado: 'numero_invalido' });
    }
    return cotizacionWhatsappSchema.parse({ estado: 'disponible', enlace_whatsapp: enlace, texto });
  }
}
