import { Module } from '@nestjs/common';
import { ArchivosModule } from '../archivos/archivos.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { JobsModule } from '../jobs/jobs.module.js';
import { ImportacionesController } from './importaciones.controller.js';
import { ImportacionesService } from './importaciones.service.js';
import { LectorImportacion } from './lector-importacion.js';
import { ProcesadorImportacion } from './procesador-importacion.js';
import { ImportacionDatosService } from './importacion-datos.service.js';
import { ValidarImportacionService } from './validar-importacion.service.js';
import { ImportacionReporteService } from './importacion-reporte.service.js';
import { AplicarImportacionService } from './aplicar-importacion.service.js';

@Module({
  imports: [ArchivosModule, AuthModule, PlanesModule, JobsModule],
  controllers: [ImportacionesController],
  providers: [
    ImportacionesService,
    LectorImportacion,
    ProcesadorImportacion,
    ImportacionDatosService,
    ValidarImportacionService,
    ImportacionReporteService,
    AplicarImportacionService,
  ],
  exports: [ImportacionesService, ImportacionDatosService, ValidarImportacionService],
})
export class ImportacionesModule {}
