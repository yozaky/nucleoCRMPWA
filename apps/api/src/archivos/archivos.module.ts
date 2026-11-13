import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DiscoStorageService } from './disco-storage.service.js';
import { HibridoStorageService } from './hibrido-storage.service.js';
import { ProcesadorImagenProducto } from './imagen-producto.service.js';
import { R2StorageService } from './r2-storage.service.js';
import { StorageService } from './storage.service.js';
import type { EntornoApi } from '../config/entorno.js';

@Module({
  providers: [
    {
      provide: StorageService,
      useFactory: (entorno: ConfigService<EntornoApi, true>) => {
        const disco = new DiscoStorageService(entorno);
        // Con R2 configurado el disco sigue siendo la copia principal y R2 el respaldo.
        return entorno.get('R2_BUCKET', { infer: true })
          ? new HibridoStorageService(disco, new R2StorageService(entorno))
          : disco;
      },
      inject: [ConfigService],
    },
    ProcesadorImagenProducto,
  ],
  exports: [StorageService, ProcesadorImagenProducto],
})
export class ArchivosModule {}
