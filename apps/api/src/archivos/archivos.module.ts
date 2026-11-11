import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DiscoStorageService } from './disco-storage.service.js';
import { ProcesadorImagenProducto } from './imagen-producto.service.js';
import { R2StorageService } from './r2-storage.service.js';
import { StorageService } from './storage.service.js';
import type { EntornoApi } from '../config/entorno.js';

@Module({
  providers: [
    {
      provide: StorageService,
      useFactory: (entorno: ConfigService<EntornoApi, true>) =>
        entorno.get('R2_BUCKET', { infer: true })
          ? new R2StorageService(entorno)
          : new DiscoStorageService(entorno),
      inject: [ConfigService],
    },
    ProcesadorImagenProducto,
  ],
  exports: [StorageService, ProcesadorImagenProducto],
})
export class ArchivosModule {}
