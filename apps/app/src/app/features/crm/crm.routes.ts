import type { Routes } from '@angular/router';
export const rutasCrm: Routes = [
  {
    path: '',
    loadComponent: () => import('../../shared/pagina-vacia.page.js').then((m) => m.PaginaVaciaPage),
    data: { titulo: 'Clientes' },
    title: 'Clientes | Núcleo',
  },
];
