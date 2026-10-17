import { LOCALE_ID, inject, provideAppInitializer } from '@angular/core';
import { registerLocaleData } from '@angular/common';
import localeMx from '@angular/common/locales/es-MX';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, RouteReuseStrategy, withComponentInputBinding } from '@angular/router';
import { IonicRouteStrategy, provideIonicAngular } from '@ionic/angular';
import { AppComponent } from './app/app.component.js';
import { rutas } from './app/app.routes.js';
import { TemaService } from './app/core/tema.service.js';
import { registrarIconos } from './app/core/iconos.js';

registerLocaleData(localeMx);
registrarIconos();
bootstrapApplication(AppComponent, {
  providers: [
    provideIonicAngular({
      mode: 'md',
      animated: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    }),
    provideAppInitializer(() => inject(TemaService).iniciar()),
    provideRouter(rutas, withComponentInputBinding()),
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    { provide: LOCALE_ID, useValue: 'es-MX' },
  ],
}).catch(() => {
  const raiz = document.querySelector('nu-root');
  if (raiz) raiz.textContent = 'No se pudo abrir Núcleo. Recarga la página para volver a intentar.';
});
