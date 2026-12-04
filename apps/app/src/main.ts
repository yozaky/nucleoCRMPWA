import { LOCALE_ID, inject, provideAppInitializer } from '@angular/core';
import { registerLocaleData } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import localeMx from '@angular/common/locales/es-MX';
import { bootstrapApplication } from '@angular/platform-browser';
import {
  provideRouter,
  RouteReuseStrategy,
  TitleStrategy,
  withComponentInputBinding,
  withPreloading,
} from '@angular/router';
import { PrecargaOciosaStrategy } from './app/core/precarga-ociosa.strategy.js';
import { IonicRouteStrategy } from '@ionic/angular/common';
import { provideIonicAngular } from '@ionic/angular/provide';
import { AppComponent } from './app/app.component.js';
import { rutas } from './app/app.routes.js';
import { TemaService } from './app/core/tema.service.js';
import { registrarIconos } from './app/core/iconos.js';
import { errorApiInterceptor, versionInterceptor } from './app/core/api.interceptors.js';
import { sessionInterceptor } from './app/core/session.interceptor.js';
import { SessionService } from './app/core/session.service.js';
import { AvisosService } from './app/core/avisos.service.js';
import { provideServiceWorker } from '@angular/service-worker';
import { habilitarPwa } from './app/core/pwa-config.js';
import { InstalacionPwaService } from './app/core/instalacion-pwa.service.js';
import { PreferenciasService } from './app/core/preferencias.service.js';
import { PreferenciasNativasService } from './app/core/preferencias-nativas.service.js';
import { UsoDatosService } from './app/core/uso-datos.service.js';
import { proveerDatosSesion } from './app/core/datos-sesion.providers.js';
import { SyncService } from './app/core/sync.service.js';
import { usoSyncInterceptor } from './app/core/uso-sync.interceptor.js';
import { retirarSplash } from './app/core/splash-nativo.js';
import { limpiarPdfNativos } from './app/core/pdf-nativo.js';
import { TituloInterfazStrategy } from './app/core/titulo-interfaz.strategy.js';
import { PushAccionesService } from './app/core/push-acciones.service.js';

registerLocaleData(localeMx);
registrarIconos();
bootstrapApplication(AppComponent, {
  providers: [
    proveerDatosSesion(),
    provideAppInitializer(() => limpiarPdfNativos()),
    provideAppInitializer(() => inject(PushAccionesService).iniciar()),
    provideAppInitializer(() => {
      const nativas = inject(PreferenciasNativasService);
      const preferencias = inject(PreferenciasService);
      const tema = inject(TemaService);
      return nativas.restaurar().then(() => {
        preferencias.iniciar();
        tema.iniciar();
      });
    }),
    provideAppInitializer(() => inject(UsoDatosService).iniciar()),
    provideAppInitializer(() => inject(InstalacionPwaService).iniciar()),
    provideServiceWorker('ngsw-worker.js', {
      enabled: habilitarPwa(),
      registrationStrategy: 'registerWhenStable:30000',
      updateViaCache: 'none',
    }),
    provideHttpClient(
      withInterceptors([
        errorApiInterceptor,
        versionInterceptor,
        sessionInterceptor,
        usoSyncInterceptor,
      ]),
    ),
    provideAppInitializer(() => {
      const sesion = inject(SessionService);
      const avisos = inject(AvisosService);
      const sync = inject(SyncService);
      return sesion.restaurar().then(() => {
        const fallo = sesion.fallo();
        if (fallo && fallo.status !== 401 && sesion.estado() !== 'local') avisos.mostrar(fallo);
        sync.iniciar();
      });
    }),
    provideIonicAngular({
      mode: 'md',
      animated: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    }),
    provideRouter(rutas, withComponentInputBinding(), withPreloading(PrecargaOciosaStrategy)),
    { provide: TitleStrategy, useClass: TituloInterfazStrategy },
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    { provide: LOCALE_ID, useValue: 'es-MX' },
  ],
})
  .then(() => retirarSplash())
  .catch(() => {
    const raiz = document.querySelector('nu-root');
    if (raiz)
      raiz.textContent = 'No se pudo abrir Núcleo. Recarga la página para volver a intentar.';
    void retirarSplash();
  });
