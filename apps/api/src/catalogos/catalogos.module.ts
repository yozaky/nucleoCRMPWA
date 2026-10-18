import { Module } from '@nestjs/common';
import { PlanesModule } from '../planes/planes.module.js';
import { CatalogosController } from './catalogos.controller.js';
import { CatalogosService } from './catalogos.service.js';

@Module({
  imports: [PlanesModule],
  controllers: [CatalogosController],
  providers: [CatalogosService],
})
export class CatalogosModule {}
