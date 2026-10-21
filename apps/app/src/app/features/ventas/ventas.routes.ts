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
  {
    path: 'cotizaciones/nueva',
    loadComponent: () =>
      import('./cotizacion-formulario.page.js').then((m) => m.CotizacionFormularioPage),
    title: 'Nueva cotización | Núcleo',
  },
  {
    path: 'cotizaciones/:id',
    loadComponent: () => import('./cotizacion.page.js').then((m) => m.CotizacionPage),
    title: 'Cotización | Núcleo',
  },
  {
    path: 'cotizaciones/:id/editar',
    loadComponent: () =>
      import('./cotizacion-formulario.page.js').then((m) => m.CotizacionFormularioPage),
    title: 'Editar cotización | Núcleo',
  },
];
