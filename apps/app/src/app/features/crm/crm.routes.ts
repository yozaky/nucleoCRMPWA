import type { Routes } from '@angular/router';
import { exigirAcceso } from '../../core/acceso.guard.js';
import type { ClienteFormularioPage } from './cliente-formulario.page.js';
import type { ClienteDetallePage } from './cliente-detalle.page.js';

const formulario: Routes[number] = {
  canMatch: [exigirAcceso({ permiso: 'clientes.editar', capacidad: 'crm', escritura: true })],
  canDeactivate: [(pagina: ClienteFormularioPage) => pagina.puedeSalir()],
  loadComponent: () => import('./cliente-formulario.page.js').then((m) => m.ClienteFormularioPage),
};
export const rutasCrm: Routes = [
  {
    path: ':id/privacidad/conservacion',
    title: 'Conservación de datos | Núcleo',
    canMatch: [exigirAcceso({ permiso: 'privacidad.administrar', consulta: true })],
    canDeactivate: [(p: import('./conservacion.page.js').ConservacionPage) => p.puedeSalir()],
    loadComponent: () => import('./conservacion.page.js').then((m) => m.ConservacionPage),
  },
  {
    path: ':id/privacidad',
    title: 'Privacidad del cliente | Núcleo',
    canMatch: [exigirAcceso({ permiso: 'privacidad.administrar', consulta: true })],
    canDeactivate: [
      (p: import('./privacidad-cliente.page.js').PrivacidadClientePage) => p.puedeSalir(),
    ],
    loadComponent: () =>
      import('./privacidad-cliente.page.js').then((m) => m.PrivacidadClientePage),
  },
  { ...formulario, path: 'nuevo', title: 'Nuevo cliente | Núcleo' },
  { ...formulario, path: ':id/editar', title: 'Editar cliente | Núcleo' },
  {
    path: ':id',
    canDeactivate: [(pagina: ClienteDetallePage) => pagina.puedeSalir()],
    title: 'Cliente | Núcleo',
    loadComponent: () => import('./cliente-detalle.page.js').then((m) => m.ClienteDetallePage),
  },
  {
    path: '',
    loadComponent: () => import('./clientes.page.js').then((m) => m.ClientesPage),
    title: 'Clientes | Núcleo',
  },
];
