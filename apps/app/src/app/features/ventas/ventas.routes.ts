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
    pathMatch: 'full',
    loadComponent: () => import('./cotizaciones.page.js').then((m) => m.CotizacionesPage),
    title: 'Cotizaciones | Núcleo',
  },
];
