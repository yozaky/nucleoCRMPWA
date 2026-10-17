import type { Routes } from '@angular/router';
export const rutasAjustes: Routes = [
  {
    path: '',
    loadComponent: () => import('./ajustes.page.js').then((m) => m.AjustesPage),
    title: 'Ajustes | Núcleo',
  },
];
