import { Module } from '@nestjs/common';
import { PlanesModule } from '../planes/planes.module.js';
import { CatalogosController } from './catalogos.controller.js';
import { CatalogosService } from './catalogos.service.js';
import { CategoriasController } from './categorias.controller.js';
import { CategoriasService } from './categorias.service.js';
import { AlmacenesController } from './almacenes.controller.js';
import { AlmacenesService } from './almacenes.service.js';
import { ArchivosModule } from '../archivos/archivos.module.js';
import { NegocioController } from './negocio.controller.js';

@Module({
  imports: [PlanesModule, ArchivosModule],
  controllers: [CatalogosController, CategoriasController, AlmacenesController, NegocioController],
  providers: [CatalogosService, CategoriasService, AlmacenesService],
  exports: [CatalogosService],
})
export class CatalogosModule {}
