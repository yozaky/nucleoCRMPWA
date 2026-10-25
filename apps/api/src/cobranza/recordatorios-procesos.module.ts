import { Module } from '@nestjs/common';
import { PlanesModule } from '../planes/planes.module.js';
import { GenerarRecordatoriosService } from './generar-recordatorios.service.js';
import { DespacharRecordatoriosService } from './despachar-recordatorios.service.js';
import { JobsModule } from '../jobs/jobs.module.js';
@Module({
  imports: [PlanesModule, JobsModule],
  providers: [GenerarRecordatoriosService, DespacharRecordatoriosService],
  exports: [GenerarRecordatoriosService, DespacharRecordatoriosService],
})
export class RecordatoriosProcesosModule {}
