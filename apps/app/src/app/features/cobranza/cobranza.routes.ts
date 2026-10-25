import type { Routes } from '@angular/router';
import { exigirAcceso } from '../../core/acceso.guard.js';
export const rutasCobranza: Routes = [
  {
    path: 'hoy',
    title: 'Cobros de hoy | Núcleo',
    canMatch: [exigirAcceso({ permiso: 'cobranza.ver', capacidad: 'ventas', consulta: true })],
    loadComponent: () => import('./cobros-hoy.page.js').then((m) => m.CobrosHoyPage),
  },
  {
    path: '',
    pathMatch: 'full',
    title: 'Cobranza | Núcleo',
    loadComponent: () => import('./cobranza.page.js').then((m) => m.CobranzaPage),
  },
  {
    path: 'clientes/:id',
    title: 'Estado de cuenta | Núcleo',
    loadComponent: () => import('./estado-cuenta.page.js').then((m) => m.EstadoCuentaPage),
  },
  {
    path: 'pagos/nuevo',
    title: 'Registrar pago | Núcleo',
    canMatch: [exigirAcceso({ permiso: 'cobranza.cobrar', capacidad: 'ventas', escritura: true })],
    canDeactivate: [(p: import('./pago-formulario.page.js').PagoFormularioPage) => p.puedeSalir()],
    loadComponent: () => import('./pago-formulario.page.js').then((m) => m.PagoFormularioPage),
  },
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
