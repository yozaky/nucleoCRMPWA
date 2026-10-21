import type { Routes } from '@angular/router';
export const rutasVentas: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./ventas.page.js').then((m) => m.VentasPage),
    title: 'Ventas | Núcleo',
  },
  {
    path: 'cotizaciones',
    loadComponent: () => import('../../shared/pagina-vacia.page.js').then((m) => m.PaginaVaciaPage),
    data: { titulo: 'Cotizaciones' },
    title: 'Cotizaciones | Núcleo',
  },
];
