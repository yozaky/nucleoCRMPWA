import { Module } from '@nestjs/common';
import { InventarioService } from './inventario.service.js';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { InventarioAccesoService } from './inventario-acceso.service.js';
import { InventarioConsultaService } from './inventario-consulta.service.js';
import { InventarioController } from './inventario.controller.js';

@Module({
  imports: [AuthModule, PlanesModule],
  providers: [InventarioService, InventarioAccesoService, InventarioConsultaService],
  controllers: [InventarioController],
  exports: [InventarioService],
})
export class InventarioModule {}
