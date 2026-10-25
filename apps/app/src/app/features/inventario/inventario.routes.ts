import type { Routes } from '@angular/router';
export const rutasInventario: Routes = [
  {
    path: '',
    loadComponent: () => import('./existencias.page.js').then((m) => m.ExistenciasPage),
    title: 'Inventario | Núcleo',
  },
];
