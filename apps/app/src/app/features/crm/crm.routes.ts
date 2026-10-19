import type { Routes } from '@angular/router';
export const rutasCrm: Routes = [
  {
    path: '',
    loadComponent: () => import('./clientes.page.js').then((m) => m.ClientesPage),
    title: 'Clientes | Núcleo',
  },
];
