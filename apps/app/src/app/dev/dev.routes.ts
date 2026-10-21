import type { Routes } from '@angular/router';
import { AccesoService } from '../core/acceso.service.js';
import { AVISO_NAVEGACION, BASE_NAVEGACION } from '../core/destinos.js';
import { crearAccesoDiseno } from './acceso-diseno.js';
import { exigirAcceso } from '../core/acceso.guard.js';

export const rutasDesarrollo: Routes = [
  {
    path: 'dev/notas-venta',
    title: 'Diseño de notas de venta | Núcleo',
    loadComponent: () => import('./notas-venta.page.js').then((m) => m.NotasVentaDisenoPage),
  },
  {
    path: 'dev/pedidos',
    title: 'Diseño de pedidos | Núcleo',
    loadComponent: () => import('./pedidos.page.js').then((m) => m.PedidosDisenoPage),
  },
  {
    path: 'dev/ventas',
    title: 'Diseño de cotizaciones | Núcleo',
    loadComponent: () => import('./ventas.page.js').then((m) => m.VentasDisenoPage),
  },
  {
    path: 'dev/relaciones',
    title: 'Prueba real de relaciones | Núcleo',
    canMatch: [exigirAcceso({ permiso: 'clientes.editar', capacidad: 'crm', escritura: true })],
    loadComponent: () => import('./relaciones.page.js').then((m) => m.RelacionesPruebaPage),
  },
  {
    path: 'dev/sync',
    title: 'Prueba real de sincronización | Núcleo',
    canMatch: [exigirAcceso({ permiso: 'clientes.editar', capacidad: 'crm', escritura: true })],
    loadComponent: () => import('./sync.page.js').then((m) => m.SyncPruebaPage),
  },
  {
    path: 'dev/http',
    title: 'Conexión y sesión | Núcleo',
    loadComponent: () => import('./http.page.js').then((m) => m.HttpPage),
  },
  ...[false, true].map((basico) => ({
    path: basico ? 'dev/navegacion-basica' : 'dev/navegacion',
    providers: [
      { provide: AccesoService, useFactory: () => crearAccesoDiseno(basico) },
      { provide: AVISO_NAVEGACION, useValue: 'Vista de diseño. Datos de ejemplo.' },
      { provide: BASE_NAVEGACION, useValue: basico ? '/dev/navegacion-basica' : '/dev/navegacion' },
    ],
    loadComponent: () => import('../core/layout.component.js').then((m) => m.LayoutComponent),
    loadChildren: () => import('../core/negocio.routes.js').then((m) => m.rutasNegocio),
  })),
  {
    path: 'dev/estilos',
    title: 'Estilos | Núcleo',
    loadComponent: () => import('./estilos.page.js').then((m) => m.EstilosPage),
  },
];
