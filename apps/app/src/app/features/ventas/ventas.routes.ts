import type { Routes } from '@angular/router';
import { exigirNotasVenta } from './acceso-notas-venta.js';
import { exigirCotizaciones } from './acceso-cotizaciones.js';
const protegerCaptura = (p: import('./cotizacion-formulario.page.js').CotizacionFormularioPage) =>
  p.puedeSalir();
export const rutasVentas: Routes = [
  {
    path: 'notas-venta/nueva',
    canMatch: [exigirNotasVenta(true)],
    canDeactivate: [
      (p: import('./nota-venta-formulario.page.js').NotaVentaFormularioPage) => p.puedeSalir(),
    ],
    loadComponent: () =>
      import('./nota-venta-formulario.page.js').then((m) => m.NotaVentaFormularioPage),
    title: 'Nueva nota de venta | Núcleo',
  },
  {
    path: 'notas-venta/:id/editar',
    canMatch: [exigirNotasVenta(true)],
    canDeactivate: [
      (p: import('./nota-venta-formulario.page.js').NotaVentaFormularioPage) => p.puedeSalir(),
    ],
    loadComponent: () =>
      import('./nota-venta-formulario.page.js').then((m) => m.NotaVentaFormularioPage),
    title: 'Editar nota de venta | Núcleo',
  },
  {
    path: 'notas-venta',
    pathMatch: 'full',
    canMatch: [exigirNotasVenta()],
    loadComponent: () => import('./notas-venta.page.js').then((m) => m.NotasVentaPage),
    title: 'Notas de venta | Núcleo',
  },
  {
    path: 'notas-venta/:id',
    pathMatch: 'full',
    canMatch: [exigirNotasVenta()],
    loadComponent: () => import('./nota-venta.page.js').then((m) => m.NotaVentaPage),
    title: 'Nota de venta | Núcleo',
  },
  {
    path: 'pedidos/nuevo',
    canMatch: [exigirCotizaciones(true)],
    canDeactivate: [
      (p: import('./pedido-formulario.page.js').PedidoFormularioPage) => p.puedeSalir(),
    ],
    loadComponent: () => import('./pedido-formulario.page.js').then((m) => m.PedidoFormularioPage),
    title: 'Nuevo pedido | Núcleo',
  },
  {
    path: 'pedidos/:id/editar',
    canMatch: [exigirCotizaciones(true)],
    canDeactivate: [
      (p: import('./pedido-formulario.page.js').PedidoFormularioPage) => p.puedeSalir(),
    ],
    loadComponent: () => import('./pedido-formulario.page.js').then((m) => m.PedidoFormularioPage),
    title: 'Editar pedido | Núcleo',
  },
  {
    path: 'pedidos',
    pathMatch: 'full',
    canMatch: [exigirCotizaciones()],
    loadComponent: () => import('./pedidos.page.js').then((m) => m.PedidosPage),
    title: 'Pedidos | Núcleo',
  },
  {
    path: 'pedidos/:id',
    pathMatch: 'full',
    canMatch: [exigirCotizaciones()],
    loadComponent: () => import('./pedido.page.js').then((m) => m.PedidoPage),
    title: 'Pedido | Núcleo',
  },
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
