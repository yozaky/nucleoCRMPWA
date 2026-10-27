import type { Routes } from '@angular/router';
import { rutasDesarrollo } from './dev/dev.routes.js';
import { exigirAcceso } from './core/acceso.guard.js';

export const rutas: Routes = [
  ...rutasDesarrollo,
  {
    path: 'privacidad/aviso/:id',
    title: 'Aviso de privacidad del negocio | Núcleo',
    loadComponent: () =>
      import('./features/privacidad/aviso-publico.page.js').then((m) => m.AvisoPublicoPage),
  },
  {
    path: 'acceso',
    loadChildren: () => import('./features/acceso/acceso.routes.js').then((m) => m.rutasAcceso),
  },
  {
    path: '',
    canMatch: [exigirAcceso()],
    loadComponent: () => import('./core/layout.component.js').then((m) => m.LayoutComponent),
    loadChildren: () => import('./core/negocio.routes.js').then((m) => m.rutasNegocio),
  },
];
