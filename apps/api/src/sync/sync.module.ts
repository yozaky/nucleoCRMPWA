import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { ClienteSyncService } from './cliente-sync.service.js';
import { ManejadoresSync } from './manejadores-sync.js';
import { SyncController } from './sync.controller.js';
import { SyncService } from './sync.service.js';

@Module({
  imports: [AuthModule, PlanesModule],
  controllers: [SyncController],
  providers: [
    ClienteSyncService,
    SyncService,
    {
      provide: ManejadoresSync,
      inject: [ClienteSyncService],
      useFactory: (clientes: ClienteSyncService) => {
        const registro = new ManejadoresSync();
        registro.registrar(clientes);
        return registro;
      },
    },
  ],
})
export class SyncModule {}
