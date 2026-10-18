import { Module } from '@nestjs/common';
import { DiscoStorageService } from './disco-storage.service.js';
import { ProcesadorImagenProducto } from './imagen-producto.service.js';
import { StorageService } from './storage.service.js';

@Module({
  providers: [{ provide: StorageService, useClass: DiscoStorageService }, ProcesadorImagenProducto],
  exports: [StorageService, ProcesadorImagenProducto],
})
export class ArchivosModule {}
