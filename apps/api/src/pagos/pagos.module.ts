import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { PagosAccesoService } from './pagos-acceso.service.js';
import { PagosConsultaService } from './pagos-consulta.service.js';
import { PagosController } from './pagos.controller.js';
import { FoliosModule } from '../folios/folios.module.js';
import { PagosService } from './pagos.service.js';
import { SaldosClienteService } from './saldos-cliente.service.js';
@Module({
  imports: [AuthModule, PlanesModule, FoliosModule],
  providers: [PagosAccesoService, PagosConsultaService, PagosService, SaldosClienteService],
  controllers: [PagosController],
  exports: [PagosAccesoService, PagosConsultaService, SaldosClienteService, PagosService],
})
export class PagosModule {}
