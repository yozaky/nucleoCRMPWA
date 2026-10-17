import { LOCALE_ID } from '@angular/core';
import { registerLocaleData } from '@angular/common';
import localeMx from '@angular/common/locales/es-MX';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideIonicAngular } from '@ionic/angular';
import { AppComponent } from './app/app.component.js';

registerLocaleData(localeMx);
bootstrapApplication(AppComponent, {
  providers: [provideIonicAngular({ mode: 'md' }), { provide: LOCALE_ID, useValue: 'es-MX' }],
}).catch(() => {
  const raiz = document.querySelector('nu-root');
  if (raiz) raiz.textContent = 'No se pudo abrir Núcleo. Recarga la página para volver a intentar.';
});
