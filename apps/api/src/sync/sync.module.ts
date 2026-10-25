import { PedidoLecturaSyncService } from './pedido-lectura-sync.service.js';
import { NotaVentaSyncService } from './nota-venta-sync.service.js';
import { NotaVentaLecturaSyncService } from './nota-venta-lectura-sync.service.js';
import { PagoLecturaSyncService } from './pago-lectura-sync.service.js';
import { PagoSyncService } from './pago-sync.service.js';
import { PagosModule } from '../pagos/pagos.module.js';
import { NotasVentaModule } from '../notas-venta/notas-venta.module.js';
import { PedidosModule } from '../pedidos/pedidos.module.js';
import { PedidoSyncService } from './pedido-sync.service.js';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { ClienteSyncService } from './cliente-sync.service.js';
import { ContactoSyncService } from './contacto-sync.service.js';
import { DireccionSyncService } from './direccion-sync.service.js';
import { EtiquetaSyncService } from './etiqueta-sync.service.js';
import { ClienteEtiquetaSyncService } from './cliente-etiqueta-sync.service.js';
import { ManejadoresSync } from './manejadores-sync.js';
import { SyncController } from './sync.controller.js';
import { SyncService } from './sync.service.js';
import { CursoresSync } from './cursor-sync.js';
import { LectoresSync } from './lectores-sync.js';
import { SyncLecturaService } from './sync-lectura.service.js';
import { CatalogoSyncService } from './catalogo-sync.service.js';
import { ClientesModule } from '../clientes/clientes.module.js';
import { ClienteRelacionesSyncService } from './cliente-relaciones-sync.service.js';
import { CrmLecturaSyncService } from './crm-lectura-sync.service.js';
import { NotaSyncService } from './nota-sync.service.js';
import { OportunidadSyncService } from './oportunidad-sync.service.js';
import { CrmModule } from '../crm/crm.module.js';
import { TareaSyncService } from './tarea-sync.service.js';
import { ActividadSyncService } from './actividad-sync.service.js';
import { CotizacionesModule } from '../cotizaciones/cotizaciones.module.js';
import { CotizacionSyncService } from './cotizacion-sync.service.js';
import { CotizacionLecturaSyncService } from './cotizacion-lectura-sync.service.js';

@Module({
  imports: [
    PagosModule,
    NotasVentaModule,
    PedidosModule,
    AuthModule,
    PlanesModule,
    ClientesModule,
    CrmModule,
    CotizacionesModule,
  ],
  controllers: [SyncController],
  providers: [
    CursoresSync,
    CatalogoSyncService,
    ClienteRelacionesSyncService,
    CrmLecturaSyncService,
    LectoresSync,
    SyncLecturaService,
    ClienteSyncService,
    NotaSyncService,
    TareaSyncService,
    ActividadSyncService,
    OportunidadSyncService,
    ContactoSyncService,
    DireccionSyncService,
    EtiquetaSyncService,
    ClienteEtiquetaSyncService,
    SyncService,
    CotizacionSyncService,
    PedidoSyncService,
    NotaVentaSyncService,
    CotizacionLecturaSyncService,
    PedidoLecturaSyncService,
    NotaVentaLecturaSyncService,
    PagoLecturaSyncService,
    PagoSyncService,
    {
      provide: ManejadoresSync,
      inject: [
        PagoSyncService,
        NotaVentaSyncService,
        PedidoSyncService,
        CotizacionSyncService,
        TareaSyncService,
        ActividadSyncService,
        OportunidadSyncService,
        NotaSyncService,
        ClienteSyncService,
        ContactoSyncService,
        DireccionSyncService,
        EtiquetaSyncService,
        ClienteEtiquetaSyncService,
      ],
      useFactory: (
        pagos: PagoSyncService,
        notasVenta: NotaVentaSyncService,
        pedidos: PedidoSyncService,
        cotizaciones: CotizacionSyncService,
        tareas: TareaSyncService,
        actividades: ActividadSyncService,
        oportunidades: OportunidadSyncService,
        notas: NotaSyncService,
        clientes: ClienteSyncService,
        contactos: ContactoSyncService,
        direcciones: DireccionSyncService,
        etiquetas: EtiquetaSyncService,
        asociaciones: ClienteEtiquetaSyncService,
      ) => {
        const registro = new ManejadoresSync();
        registro.registrar(pagos);
        registro.registrar(notasVenta);
        registro.registrar(pedidos);
        registro.registrar(cotizaciones);
        registro.registrar(tareas);
        registro.registrar(actividades);
        registro.registrar(oportunidades);
        registro.registrar(notas);
        registro.registrar(clientes);
        registro.registrar(contactos);
        registro.registrar(direcciones);
        registro.registrar(etiquetas);
        registro.registrar(asociaciones);
        return registro;
      },
    },
  ],
})
export class SyncModule {}
