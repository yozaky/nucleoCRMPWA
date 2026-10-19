import { Module } from '@nestjs/common';
import { ArchivosModule } from '../archivos/archivos.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { JobsModule } from '../jobs/jobs.module.js';
import { ImportacionesController } from './importaciones.controller.js';
import { ImportacionesService } from './importaciones.service.js';
import { LectorImportacion } from './lector-importacion.js';

@Module({
  imports: [ArchivosModule, AuthModule, PlanesModule, JobsModule],
  controllers: [ImportacionesController],
  providers: [ImportacionesService, LectorImportacion],
})
export class ImportacionesModule {}
