import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { ClienteSyncService } from './cliente-sync.service.js';
import { ContactoSyncService } from './contacto-sync.service.js';
import { DireccionSyncService } from './direccion-sync.service.js';
import { ManejadoresSync } from './manejadores-sync.js';
import { SyncController } from './sync.controller.js';
import { SyncService } from './sync.service.js';
import { CursoresSync } from './cursor-sync.js';
import { LectoresSync } from './lectores-sync.js';
import { SyncLecturaService } from './sync-lectura.service.js';
import { CatalogoSyncService } from './catalogo-sync.service.js';
import { ClientesModule } from '../clientes/clientes.module.js';

@Module({
  imports: [AuthModule, PlanesModule, ClientesModule],
  controllers: [SyncController],
  providers: [
    CursoresSync,
    CatalogoSyncService,
    LectoresSync,
    SyncLecturaService,
    ClienteSyncService,
    ContactoSyncService,
    DireccionSyncService,
    SyncService,
    {
      provide: ManejadoresSync,
      inject: [ClienteSyncService, ContactoSyncService, DireccionSyncService],
      useFactory: (
        clientes: ClienteSyncService,
        contactos: ContactoSyncService,
        direcciones: DireccionSyncService,
      ) => {
        const registro = new ManejadoresSync();
        registro.registrar(clientes);
        registro.registrar(contactos);
        registro.registrar(direcciones);
        return registro;
      },
    },
  ],
})
export class SyncModule {}
