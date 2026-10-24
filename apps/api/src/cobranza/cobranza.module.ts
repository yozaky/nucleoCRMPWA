import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { PagosModule } from '../pagos/pagos.module.js';
import { EstadoCuentaService } from './estado-cuenta.service.js';
import { EstadoCuentaController } from './estado-cuenta.controller.js';
import { CobranzaController } from './cobranza.controller.js';
import { CobranzaService } from './cobranza.service.js';
import { EstadoCuentaPdfService } from './estado-cuenta-pdf.service.js';
@Module({
  imports: [AuthModule, PlanesModule, PagosModule],
  providers: [EstadoCuentaService, CobranzaService, EstadoCuentaPdfService],
  controllers: [EstadoCuentaController, CobranzaController],
  exports: [EstadoCuentaService],
})
export class CobranzaModule {}
