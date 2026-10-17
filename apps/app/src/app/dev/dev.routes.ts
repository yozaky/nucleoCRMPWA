import type { Routes } from '@angular/router';

export const rutasDesarrollo: Routes = [
  {
    path: 'dev/estilos',
    title: 'Estilos | Núcleo',
    loadComponent: () => import('./estilos.page.js').then((m) => m.EstilosPage),
  },
];
