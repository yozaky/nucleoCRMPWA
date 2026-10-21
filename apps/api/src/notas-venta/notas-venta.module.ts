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
@Module({
  imports: [
    InventarioModule,
    DocumentosVentaModule,
    AuthModule,
    PlanesModule,
    ClientesModule,
    CrmModule,
    FoliosModule,
  ],
  providers: [NotasVentaService, EmisionNotaService],
  controllers: [NotasVentaController],
  exports: [NotasVentaService],
})
export class NotasVentaModule {}
