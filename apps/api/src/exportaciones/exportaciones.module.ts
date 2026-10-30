import { Module } from '@nestjs/common';
import { ArchivosModule } from '../archivos/archivos.module.js';
import { ExportacionesController } from './exportaciones.controller.js';
import { ExportacionesService } from './exportaciones.service.js';

@Module({
  imports: [ArchivosModule],
  controllers: [ExportacionesController],
  providers: [ExportacionesService],
  exports: [ExportacionesService],
})
export class ExportacionesModule {}
