import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { PagosModule } from '../pagos/pagos.module.js';
import { EstadoCuentaService } from './estado-cuenta.service.js';
import { EstadoCuentaController } from './estado-cuenta.controller.js';
@Module({
  imports: [AuthModule, PlanesModule, PagosModule],
  providers: [EstadoCuentaService],
  controllers: [EstadoCuentaController],
  exports: [EstadoCuentaService],
})
export class CobranzaModule {}
