import { Module } from '@nestjs/common';
import { PlanesModule } from '../planes/planes.module.js';
import { GenerarRecordatoriosService } from './generar-recordatorios.service.js';
@Module({
  imports: [PlanesModule],
  providers: [GenerarRecordatoriosService],
  exports: [GenerarRecordatoriosService],
})
export class RecordatoriosProcesosModule {}
