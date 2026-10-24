import type { Routes } from '@angular/router';
export const rutasCobranza: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'pagos' },
  {
    path: 'pagos',
    pathMatch: 'full',
    title: 'Pagos | Núcleo',
    loadComponent: () => import('./pagos.page.js').then((m) => m.PagosPage),
  },
  {
    path: 'pagos/:id',
    title: 'Pago | Núcleo',
    loadComponent: () => import('./pago.page.js').then((m) => m.PagoPage),
  },
];
