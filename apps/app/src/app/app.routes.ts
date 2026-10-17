import type { Routes } from '@angular/router';
import { rutasDesarrollo } from './dev/dev.routes.js';

export const rutas: Routes = [
  ...rutasDesarrollo,
  { path: '', pathMatch: 'full', redirectTo: 'acceso' },
  {
    path: 'acceso',
    loadChildren: () => import('./features/acceso/acceso.routes.js').then((m) => m.rutasAcceso),
  },
  {
    path: 'clientes',
    loadChildren: () => import('./features/crm/crm.routes.js').then((m) => m.rutasCrm),
  },
  {
    path: 'ventas',
    loadChildren: () => import('./features/ventas/ventas.routes.js').then((m) => m.rutasVentas),
  },
  {
    path: 'inventario',
    loadChildren: () =>
      import('./features/inventario/inventario.routes.js').then((m) => m.rutasInventario),
  },
  {
    path: 'inicio',
    loadChildren: () => import('./features/panel/panel.routes.js').then((m) => m.rutasPanel),
  },
  {
    path: 'ajustes',
    loadChildren: () => import('./features/ajustes/ajustes.routes.js').then((m) => m.rutasAjustes),
  },
  { path: '**', redirectTo: 'acceso' },
];
