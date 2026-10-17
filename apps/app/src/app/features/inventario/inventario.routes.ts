import type { Routes } from '@angular/router';
export const rutasInventario: Routes = [
  {
    path: '',
    loadComponent: () => import('../../shared/pagina-vacia.page.js').then((m) => m.PaginaVaciaPage),
    data: { titulo: 'Inventario' },
    title: 'Inventario | Núcleo',
  },
];
