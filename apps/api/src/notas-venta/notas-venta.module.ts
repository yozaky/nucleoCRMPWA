import { NotaVentaPdfService } from './nota-venta-pdf.service.js';
import { DocumentosVentaModule } from '../documentos-venta/documentos-venta.module.js';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { ClientesModule } from '../clientes/clientes.module.js';
import { CrmModule } from '../crm/crm.module.js';
import { FoliosModule } from '../folios/folios.module.js';
import { NotasVentaService } from './notas-venta.service.js';
import { NotasVentaController } from './notas-venta.controller.js';
import { EmisionNotaService } from './emision-nota.service.js';
import { InventarioModule } from '../inventario/inventario.module.js';
import { PedidosModule } from '../pedidos/pedidos.module.js';
import { CotizacionesModule } from '../cotizaciones/cotizaciones.module.js';
import { ConversionesVentaController } from './conversiones-venta.controller.js';
import { PagosModule } from '../pagos/pagos.module.js';
@Module({
  imports: [
    PagosModule,
    PedidosModule,
    CotizacionesModule,
    InventarioModule,
    DocumentosVentaModule,
    AuthModule,
    PlanesModule,
    ClientesModule,
    CrmModule,
    FoliosModule,
  ],
  providers: [NotasVentaService, EmisionNotaService, NotaVentaPdfService],
  controllers: [NotasVentaController, ConversionesVentaController],
  exports: [NotasVentaService],
})
export class NotasVentaModule {}
