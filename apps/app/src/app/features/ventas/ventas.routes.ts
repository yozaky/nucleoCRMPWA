import type { Routes } from '@angular/router';
import { exigirCotizaciones } from './acceso-cotizaciones.js';
const protegerCaptura = (p: import('./cotizacion-formulario.page.js').CotizacionFormularioPage) =>
  p.puedeSalir();
export const rutasVentas: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./ventas.page.js').then((m) => m.VentasPage),
    title: 'Ventas | Núcleo',
  },
  {
    path: 'cotizaciones',
    canMatch: [exigirCotizaciones()],
    pathMatch: 'full',
    loadComponent: () => import('./cotizaciones.page.js').then((m) => m.CotizacionesPage),
    title: 'Cotizaciones | Núcleo',
  },
  {
    path: 'cotizaciones/nueva',
    canMatch: [exigirCotizaciones(true)],
    canDeactivate: [protegerCaptura],
    loadComponent: () =>
      import('./cotizacion-formulario.page.js').then((m) => m.CotizacionFormularioPage),
    title: 'Nueva cotización | Núcleo',
  },
  {
    path: 'cotizaciones/:id',
    pathMatch: 'full',
    canMatch: [exigirCotizaciones()],
    loadComponent: () => import('./cotizacion.page.js').then((m) => m.CotizacionPage),
    title: 'Cotización | Núcleo',
  },
  {
    path: 'cotizaciones/:id/editar',
    canMatch: [exigirCotizaciones(true)],
    canDeactivate: [protegerCaptura],
    loadComponent: () =>
      import('./cotizacion-formulario.page.js').then((m) => m.CotizacionFormularioPage),
    title: 'Editar cotización | Núcleo',
  },
];
