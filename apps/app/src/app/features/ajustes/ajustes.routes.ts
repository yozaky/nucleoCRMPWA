import type { Routes } from '@angular/router';
export const rutasAjustes: Routes = [
  {
    path: '',
    loadComponent: () => import('../../shared/pagina-vacia.page.js').then((m) => m.PaginaVaciaPage),
    data: { titulo: 'Ajustes' },
    title: 'Ajustes | Núcleo',
  },
];
