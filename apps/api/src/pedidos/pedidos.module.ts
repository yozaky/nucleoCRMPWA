import { PedidoPdfService } from './pedido-pdf.service.js';
import { DocumentosVentaModule } from '../documentos-venta/documentos-venta.module.js';
import { CotizacionesModule } from '../cotizaciones/cotizaciones.module.js';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { ClientesModule } from '../clientes/clientes.module.js';
import { CrmModule } from '../crm/crm.module.js';
import { FoliosModule } from '../folios/folios.module.js';
import { PedidosService } from './pedidos.service.js';
import { PedidosController } from './pedidos.controller.js';
@Module({
  imports: [
    CotizacionesModule,
    DocumentosVentaModule,
    AuthModule,
    PlanesModule,
    ClientesModule,
    CrmModule,
    FoliosModule,
  ],
  providers: [PedidosService, PedidoPdfService],
  controllers: [PedidosController],
  exports: [PedidosService],
})
export class PedidosModule {}
