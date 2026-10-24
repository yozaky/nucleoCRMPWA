import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { PagosAccesoService } from './pagos-acceso.service.js';
import { PagosConsultaService } from './pagos-consulta.service.js';
import { PagosController } from './pagos.controller.js';
@Module({
  imports: [AuthModule, PlanesModule],
  providers: [PagosAccesoService, PagosConsultaService],
  controllers: [PagosController],
  exports: [PagosAccesoService, PagosConsultaService],
})
export class PagosModule {}
