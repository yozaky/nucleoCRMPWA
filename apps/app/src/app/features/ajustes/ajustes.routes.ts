import type { Routes } from '@angular/router';
export const rutasAjustes: Routes = [
  {
    path: 'privacidad',
    loadComponent: () => import('./documentos.page.js').then((m) => m.DocumentosAjustesPage),
    data: { tipo: 'privacidad' },
    title: 'Aviso de privacidad | Núcleo',
  },
  {
    path: 'terminos',
    loadComponent: () => import('./documentos.page.js').then((m) => m.DocumentosAjustesPage),
    data: { tipo: 'terminos' },
    title: 'Términos y encargo | Núcleo',
  },
  {
    path: '',
    loadComponent: () => import('./ajustes.page.js').then((m) => m.AjustesPage),
    title: 'Ajustes | Núcleo',
  },
];
