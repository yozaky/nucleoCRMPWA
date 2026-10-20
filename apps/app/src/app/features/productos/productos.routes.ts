import type { Routes } from '@angular/router';
import { exigirAcceso } from '../../core/acceso.guard.js';
import { ACCESO_CATALOGO } from '../../data/editor-productos.js';
import type { ProductoFormularioPage } from './producto-formulario.page.js';
const formulario: Routes[number] = {
  canMatch: [exigirAcceso(ACCESO_CATALOGO)],
  canDeactivate: [(p: ProductoFormularioPage) => p.puedeSalir()],
  loadComponent: () =>
    import('./producto-formulario.page.js').then((m) => m.ProductoFormularioPage),
};
export const rutasProductos: Routes = [
  {
    path: 'categorias',
    title: 'Categorías | Núcleo',
    canDeactivate: [(p: import('./categorias.page.js').CategoriasPage) => p.puedeSalir()],
    loadComponent: () => import('./categorias.page.js').then((m) => m.CategoriasPage),
  },
  { ...formulario, path: 'nuevo', title: 'Nuevo producto | Núcleo' },
  { ...formulario, path: ':id/editar', title: 'Editar producto | Núcleo' },
  {
    path: '',
    title: 'Productos | Núcleo',
    loadComponent: () => import('./productos.page.js').then((m) => m.ProductosPage),
  },
];
