import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { PagosAccesoService } from './pagos-acceso.service.js';
import { PagosConsultaService } from './pagos-consulta.service.js';
import { PagosController } from './pagos.controller.js';
import { FoliosModule } from '../folios/folios.module.js';
import { PagosService } from './pagos.service.js';
import { SaldosClienteService } from './saldos-cliente.service.js';
import { ArchivosModule } from '../archivos/archivos.module.js';
import { ComprobanteProcesador } from '../archivos/comprobante-procesador.service.js';
import { ComprobantesController } from './comprobantes.controller.js';
import { ComprobantesService } from './comprobantes.service.js';
@Module({
  imports: [AuthModule, PlanesModule, FoliosModule, ArchivosModule],
  providers: [
    PagosAccesoService,
    PagosConsultaService,
    PagosService,
    SaldosClienteService,
    ComprobanteProcesador,
    ComprobantesService,
  ],
  controllers: [ComprobantesController, PagosController],
  exports: [PagosAccesoService, PagosConsultaService, SaldosClienteService, PagosService],
})
export class PagosModule {}
