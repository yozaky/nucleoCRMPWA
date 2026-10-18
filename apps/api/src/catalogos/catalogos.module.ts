import { Module } from '@nestjs/common';
import { PlanesModule } from '../planes/planes.module.js';
import { CatalogosController } from './catalogos.controller.js';
import { CatalogosService } from './catalogos.service.js';
import { CategoriasController } from './categorias.controller.js';
import { CategoriasService } from './categorias.service.js';

@Module({
  imports: [PlanesModule],
  controllers: [CatalogosController, CategoriasController],
  providers: [CatalogosService, CategoriasService],
})
export class CatalogosModule {}
