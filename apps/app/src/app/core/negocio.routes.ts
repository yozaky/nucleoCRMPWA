import { inject } from '@angular/core';
import type { Routes } from '@angular/router';
import { AccesoService } from './acceso.service.js';
import { exigirAcceso } from './acceso.guard.js';
import { DESTINOS } from './destinos.js';

function exigirDestino(ruta: string) {
  const destino = DESTINOS.find((elemento) => elemento.ruta === ruta);
  if (!destino) throw new Error('Falta el destino de navegación.');
  return exigirAcceso(destino.acceso);
}

export const rutasNegocio: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'inicio' },
  {
    path: 'inicio',
    // false selecciona el Inicio básico cuando el panel no está disponible.
    canMatch: [
      () =>
        inject(AccesoService).permite({ permiso: 'panel.ver', capacidad: 'panel', consulta: true }),
    ],
    loadChildren: () => import('../features/panel/panel.routes.js').then((m) => m.rutasPanel),
  },
  {
    path: 'inicio',
    title: 'Inicio | Núcleo',
    data: { titulo: 'Inicio' },
    loadComponent: () => import('../shared/pagina-vacia.page.js').then((m) => m.PaginaVaciaPage),
  },
  {
    path: 'clientes',
    canMatch: [exigirDestino('clientes')],
    loadChildren: () => import('../features/crm/crm.routes.js').then((m) => m.rutasCrm),
  },
  {
    path: 'ventas',
    canMatch: [exigirDestino('ventas')],
    loadChildren: () => import('../features/ventas/ventas.routes.js').then((m) => m.rutasVentas),
  },
  {
    path: 'productos',
    canMatch: [exigirDestino('productos')],
    title: 'Productos | Núcleo',
    loadComponent: () =>
      import('../features/productos/productos.page.js').then((m) => m.ProductosPage),
  },
  {
    path: 'inventario',
    canMatch: [exigirDestino('inventario')],
    loadChildren: () =>
      import('../features/inventario/inventario.routes.js').then((m) => m.rutasInventario),
  },
  {
    path: 'cobranza',
    canMatch: [exigirDestino('cobranza')],
    title: 'Cobranza | Núcleo',
    data: { titulo: 'Cobranza' },
    loadComponent: () => import('../shared/pagina-vacia.page.js').then((m) => m.PaginaVaciaPage),
  },
  {
    path: 'ajustes',
    loadChildren: () => import('../features/ajustes/ajustes.routes.js').then((m) => m.rutasAjustes),
  },
  {
    path: 'sincronizacion',
    title: 'Sincronización | Núcleo',
    loadComponent: () => import('../features/sync/sync.page.js').then((m) => m.SyncPage),
  },
  {
    path: 'mas',
    title: 'Más | Núcleo',
    loadComponent: () => import('../features/mas/mas.page.js').then((m) => m.MasPage),
  },
  {
    path: 'sin-acceso',
    title: 'Acceso no disponible | Núcleo',
    loadComponent: () => import('../shared/sin-acceso.page.js').then((m) => m.SinAccesoPage),
  },
  { path: '**', redirectTo: 'inicio' },
];
