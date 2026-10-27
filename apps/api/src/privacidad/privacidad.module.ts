import { Module } from '@nestjs/common';
import { JobsModule } from '../jobs/jobs.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { AvisoNegocioController, AvisoPublicoController } from './aviso-negocio.controller.js';
import { AvisoNegocioService } from './aviso-negocio.service.js';
import { PrivacidadClienteService } from './privacidad-cliente.service.js';
import { PrivacidadClienteController } from './privacidad-cliente.controller.js';
import { ArcoController } from './arco.controller.js';
import { ArcoService } from './arco.service.js';
import { PrivacidadAccesoService } from './privacidad-acceso.service.js';
import { AccesoDatosController } from './acceso-datos.controller.js';
import { AccesoDatosService } from './acceso-datos.service.js';
import { ConservacionService } from './conservacion.service.js';
import { ConservacionController } from './conservacion.controller.js';
import { IncidentesController } from './incidentes.controller.js';
import { IncidentesService } from './incidentes.service.js';
@Module({
  imports: [AuthModule, PlanesModule, JobsModule],
  controllers: [
    IncidentesController,
    ConservacionController,
    AccesoDatosController,
    AvisoNegocioController,
    AvisoPublicoController,
    PrivacidadClienteController,
    ArcoController,
  ],
  providers: [
    IncidentesService,
    ConservacionService,
    AvisoNegocioService,
    PrivacidadClienteService,
    ArcoService,
    PrivacidadAccesoService,
    AccesoDatosService,
  ],
})
export class PrivacidadModule {}
