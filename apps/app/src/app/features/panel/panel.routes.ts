import type { Routes } from '@angular/router';
export const rutasPanel: Routes = [
  {
    path: '',
    loadComponent: () => import('./inicio.page.js').then((m) => m.InicioPage),
    title: 'Inicio | Núcleo',
  },
];
