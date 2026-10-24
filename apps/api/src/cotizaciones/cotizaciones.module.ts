import { DocumentosVentaModule } from '../documentos-venta/documentos-venta.module.js';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { ClientesModule } from '../clientes/clientes.module.js';
import { CrmModule } from '../crm/crm.module.js';
import { FoliosModule } from '../folios/folios.module.js';
import { CotizacionesService } from './cotizaciones.service.js';
import { CotizacionesController } from './cotizaciones.controller.js';
import { CotizacionPdfService } from './cotizacion-pdf.service.js';
import { CotizacionWhatsappService } from './cotizacion-whatsapp.service.js';
@Module({
  imports: [
    DocumentosVentaModule,
    AuthModule,
    PlanesModule,
    ClientesModule,
    CrmModule,
    FoliosModule,
  ],
  providers: [CotizacionesService, CotizacionPdfService, CotizacionWhatsappService],
  controllers: [CotizacionesController],
  exports: [CotizacionesService],
})
export class CotizacionesModule {}
