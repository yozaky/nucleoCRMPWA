import { NotasVentaModule } from './notas-venta/notas-venta.module.js';
import { PagosModule } from './pagos/pagos.module.js';
import { PanelModule } from './panel/panel.module.js';
import { PrivacidadModule } from './privacidad/privacidad.module.js';
import { PrivacidadWorkerModule } from './privacidad/privacidad-worker.module.js';
import { NotificacionesModule } from './notificaciones/notificaciones.module.js';
import { NotificacionesWorkerModule } from './notificaciones/notificaciones-worker.module.js';
import { CobranzaModule } from './cobranza/cobranza.module.js';
import { PedidosModule } from './pedidos/pedidos.module.js';
import { AdminModule } from './admin/admin.module.js';
import { ExportacionesModule } from './exportaciones/exportaciones.module.js';
import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { ClsModule } from 'nestjs-cls';
import { ZodSerializerInterceptor, ZodValidationPipe } from 'nestjs-zod';
import { resolve } from 'node:path';
import { validarEntorno, type EntornoApi } from './config/entorno.js';
import { opcionesLogger } from './common/logger.js';
import { ProblemDetailsFilter } from './common/problem-details.filter.js';
import { PrismaService } from './common/prisma.js';
import { TenantContext } from './common/tenant-context.js';
import { TenantInterceptor } from './common/tenant.interceptor.js';
import { HealthController } from './health/health.controller.js';
import { AuthModule } from './auth/auth.module.js';
import { SesionVigenteInterceptor } from './auth/sesion-vigente.interceptor.js';
import { PlanesModule } from './planes/planes.module.js';
import { JwtAuthGuard } from './auth/jwt-auth.guard.js';
import { PermisosInterceptor } from './auth/permisos.interceptor.js';
import { UsuarioThrottlerGuard } from './auth/usuario-throttler.guard.js';
import { CapacidadInterceptor } from './planes/capacidad.interceptor.js';
import { CuentaContraInterceptor } from './planes/cuenta-contra.interceptor.js';
import { UsuariosModule } from './usuarios/usuarios.module.js';
import { BitacoraService } from './common/bitacora.service.js';
import { BitacoraInterceptor } from './common/bitacora.interceptor.js';
import { BitacoraModule } from './bitacora/bitacora.module.js';
import { VersionAppGuard } from './common/version-app.guard.js';
import { SyncModule } from './sync/sync.module.js';
import { InventarioModule } from './inventario/inventario.module.js';
import { CatalogosModule } from './catalogos/catalogos.module.js';
import { ProductosModule } from './productos/productos.module.js';
import { ClientesModule } from './clientes/clientes.module.js';
import { ImportacionesModule } from './importaciones/importaciones.module.js';
import { ImportacionesWorkerModule } from './importaciones/importaciones-worker.module.js';
import { CrmModule } from './crm/crm.module.js';
import { FoliosModule } from './folios/folios.module.js';
import { CotizacionesModule } from './cotizaciones/cotizaciones.module.js';
import { VencimientoWorkerModule } from './cotizaciones/vencimiento-worker.module.js';
import { SaldosWorkerModule } from './cobranza/saldos-worker.module.js';
import { RecordatoriosWorkerModule } from './cobranza/recordatorios-worker.module.js';
import { InventarioWorkerModule } from './inventario/inventario-worker.module.js';
import { FacturacionModule } from './facturacion/facturacion.module.js';
import { FacturacionWorkerModule } from './facturacion/facturacion-worker.module.js';

@Global()
@Module({
  imports: [
    ClsModule.forRoot({ global: true, middleware: { mount: true } }),
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      skipProcessEnv: true,
      ignoreEnvFile: process.env['NODE_ENV'] === 'production' || process.env['NODE_ENV'] === 'test',
      envFilePath: resolve(__dirname, '../../../.env'),
      validate: validarEntorno,
    }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (entorno: ConfigService<EntornoApi, true>) => ({
        pinoHttp: opcionesLogger(
          entorno.get('NODE_ENV', { infer: true }) === 'test'
            ? 'silent'
            : entorno.get('LOG_LEVEL', { infer: true }),
        ),
      }),
    }),
  ],
  providers: [PrismaService, TenantContext, BitacoraService],
  exports: [PrismaService, TenantContext, BitacoraService],
})
class CoreModule {}

@Module({
  imports: [
    CoreModule,
    AuthModule,
    PlanesModule,
    UsuariosModule,
    BitacoraModule,
    SyncModule,
    InventarioModule,
    CatalogosModule,
    ProductosModule,
    ClientesModule,
    CrmModule,
    FoliosModule,
    CotizacionesModule,
    PedidosModule,
    NotasVentaModule,
    PagosModule,
    CobranzaModule,
    PanelModule,
    PrivacidadModule,
    NotificacionesModule,
    ImportacionesModule,
    AdminModule,
    FacturacionModule,
    ExportacionesModule,
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_FILTER, useClass: ProblemDetailsFilter },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useExisting: JwtAuthGuard },
    { provide: APP_GUARD, useClass: VersionAppGuard },
    { provide: APP_GUARD, useClass: UsuarioThrottlerGuard },
    { provide: APP_PIPE, useClass: ZodValidationPipe },
    { provide: APP_INTERCEPTOR, useClass: TenantInterceptor },
    { provide: APP_INTERCEPTOR, useClass: SesionVigenteInterceptor },
    { provide: APP_INTERCEPTOR, useClass: PermisosInterceptor },
    { provide: APP_INTERCEPTOR, useClass: CapacidadInterceptor },
    { provide: APP_INTERCEPTOR, useClass: CuentaContraInterceptor },
    { provide: APP_INTERCEPTOR, useClass: BitacoraInterceptor },
    { provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
  ],
})
export class AppModule {}

@Module({
  imports: [
    CoreModule,
    ImportacionesWorkerModule,
    PrivacidadWorkerModule,
    VencimientoWorkerModule,
    SaldosWorkerModule,
    RecordatoriosWorkerModule,
    InventarioWorkerModule,
    NotificacionesWorkerModule,
    FacturacionWorkerModule,
  ],
})
export class WorkerModule {}
