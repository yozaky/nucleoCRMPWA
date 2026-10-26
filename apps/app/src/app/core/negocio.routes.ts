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
  {
    path: 'notificaciones',
    title: 'Notificaciones | Núcleo',
    canMatch: [exigirAcceso({ consulta: true })],
    loadComponent: () =>
      import('../features/notificaciones/notificaciones.page.js').then((m) => m.NotificacionesPage),
  },
  {
    path: 'oportunidades',
    title: 'Oportunidades | Núcleo',
    canMatch: [exigirDestino('oportunidades')],
    canDeactivate: [
      (p: import('../features/crm/oportunidades.page.js').OportunidadesPage) => p.puedeSalir(),
    ],
    loadComponent: () =>
      import('../features/crm/oportunidades.page.js').then((m) => m.OportunidadesPage),
  },
  { path: '', pathMatch: 'full', redirectTo: 'inicio' },
  {
    path: 'panel',
    title: 'Panel | Núcleo',
    canMatch: [exigirAcceso({ permiso: 'panel.ver', capacidad: 'panel', consulta: true })],
    loadComponent: () => import('../features/panel/panel.page.js').then((m) => m.PanelPage),
  },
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
    loadComponent: () => import('../features/panel/inicio.page.js').then((m) => m.InicioPage),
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
    loadChildren: () =>
      import('../features/productos/productos.routes.js').then((m) => m.rutasProductos),
  },
  {
    path: 'inventario',
    canMatch: [exigirDestino('inventario')],
    loadChildren: () =>
      import('../features/inventario/inventario.routes.js').then((m) => m.rutasInventario),
  },
  {
    path: 'importar',
    title: 'Importar datos | Núcleo',
    canMatch: [exigirDestino('importar')],
    canDeactivate: [
      (p: import('../features/importaciones/importaciones.page.js').ImportacionesPage) =>
        p.puedeSalir(),
    ],
    loadComponent: () =>
      import('../features/importaciones/importaciones.page.js').then((m) => m.ImportacionesPage),
  },
  {
    path: 'cobranza',
    canMatch: [exigirDestino('cobranza')],
    loadChildren: () =>
      import('../features/cobranza/cobranza.routes.js').then((m) => m.rutasCobranza),
  },
  {
    path: 'ajustes',
    loadChildren: () => import('../features/ajustes/ajustes.routes.js').then((m) => m.rutasAjustes),
  },
  {
    path: 'tareas',
    title: 'Tareas | Núcleo',
    canMatch: [exigirDestino('tareas')],
    canDeactivate: [(p: import('../features/crm/tareas.page.js').TareasPage) => p.puedeSalir()],
    loadComponent: () => import('../features/crm/tareas.page.js').then((m) => m.TareasPage),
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
