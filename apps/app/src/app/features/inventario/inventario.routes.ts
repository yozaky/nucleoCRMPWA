import type { Routes } from '@angular/router';
export const rutasInventario: Routes = [
  {
    path: 'movimientos/nuevo',
    loadComponent: () =>
      import('./movimiento-formulario.page.js').then((m) => m.MovimientoFormularioPage),
    title: 'Movimiento de inventario | Núcleo',
  },
  {
    path: 'kardex',
    loadComponent: () => import('./kardex.page.js').then((m) => m.KardexPage),
    title: 'Kardex | Núcleo',
  },
  {
    path: 'movimientos/:id',
    loadComponent: () => import('./kardex.page.js').then((m) => m.KardexPage),
    title: 'Movimiento de inventario | Núcleo',
  },
  {
    path: '',
    loadComponent: () => import('./existencias.page.js').then((m) => m.ExistenciasPage),
    title: 'Inventario | Núcleo',
  },
];
