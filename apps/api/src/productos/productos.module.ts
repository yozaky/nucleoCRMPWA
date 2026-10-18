import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ArchivosModule } from '../archivos/archivos.module.js';
import { CatalogosModule } from '../catalogos/catalogos.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { ProductosController } from './productos.controller.js';
import { ProductosService } from './productos.service.js';

@Module({
  imports: [AuthModule, CatalogosModule, PlanesModule, ArchivosModule],
  controllers: [ProductosController],
  providers: [ProductosService],
})
export class ProductosModule {}
