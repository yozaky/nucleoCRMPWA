import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { ClientesModule } from '../clientes/clientes.module.js';
import { CrmAccesoService } from './crm-acceso.service.js';
import { PipelineService } from './pipeline.service.js';
import { PipelineController } from './pipeline.controller.js';
import { OportunidadesService } from './oportunidades.service.js';
import { OportunidadesController } from './oportunidades.controller.js';
import { ActividadesService } from './actividades.service.js';
import { TareasService } from './tareas.service.js';
import { TareasController } from './tareas.controller.js';
import { ActividadesController } from './actividades.controller.js';
import { PlantillasService } from './plantillas.service.js';
import { PlantillasController } from './plantillas.controller.js';
@Module({
  imports: [AuthModule, PlanesModule, ClientesModule],
  providers: [
    CrmAccesoService,
    PipelineService,
    OportunidadesService,
    ActividadesService,
    TareasService,
    PlantillasService,
  ],
  controllers: [
    PipelineController,
    OportunidadesController,
    TareasController,
    ActividadesController,
    PlantillasController,
  ],
  exports: [CrmAccesoService, OportunidadesService, TareasService, ActividadesService],
})
export class CrmModule {}
