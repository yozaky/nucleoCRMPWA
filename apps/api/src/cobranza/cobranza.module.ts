import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { PagosModule } from '../pagos/pagos.module.js';
import { EstadoCuentaService } from './estado-cuenta.service.js';
import { EstadoCuentaController } from './estado-cuenta.controller.js';
import { CobranzaController } from './cobranza.controller.js';
import { CobranzaService } from './cobranza.service.js';
import { EstadoCuentaPdfService } from './estado-cuenta-pdf.service.js';
import { ConfiguracionCobranzaService } from './configuracion-cobranza.service.js';
import { ConfiguracionCobranzaController } from './configuracion-cobranza.controller.js';
import { RecordatoriosProcesosModule } from './recordatorios-procesos.module.js';
import { RecordatoriosConsultaService } from './recordatorios-consulta.service.js';
import { RecordatoriosController } from './recordatorios.controller.js';
import { RecordatoriosAtencionService } from './recordatorios-atencion.service.js';
@Module({
  imports: [AuthModule, PlanesModule, PagosModule, RecordatoriosProcesosModule],
  providers: [
    RecordatoriosAtencionService,
    RecordatoriosConsultaService,
    EstadoCuentaService,
    CobranzaService,
    EstadoCuentaPdfService,
    ConfiguracionCobranzaService,
  ],
  controllers: [
    EstadoCuentaController,
    CobranzaController,
    ConfiguracionCobranzaController,
    RecordatoriosController,
  ],
  exports: [EstadoCuentaService],
})
export class CobranzaModule {}
