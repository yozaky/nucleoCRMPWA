import type { Routes } from '@angular/router';
export const rutasPanel: Routes = [
  {
    path: '',
    loadComponent: () => import('../../shared/pagina-vacia.page.js').then((m) => m.PaginaVaciaPage),
    data: { titulo: 'Inicio' },
    title: 'Inicio | Núcleo',
  },
];
