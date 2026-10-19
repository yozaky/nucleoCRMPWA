import type { Routes } from '@angular/router';
import { exigirAcceso } from '../../core/acceso.guard.js';
import type { ClienteFormularioPage } from './cliente-formulario.page.js';

const formulario: Routes[number] = {
  canMatch: [exigirAcceso({ permiso: 'clientes.editar', capacidad: 'crm', escritura: true })],
  canDeactivate: [(pagina: ClienteFormularioPage) => pagina.puedeSalir()],
  loadComponent: () => import('./cliente-formulario.page.js').then((m) => m.ClienteFormularioPage),
};
export const rutasCrm: Routes = [
  { ...formulario, path: 'nuevo', title: 'Nuevo cliente | Núcleo' },
  { ...formulario, path: ':id/editar', title: 'Editar cliente | Núcleo' },
  {
    path: ':id',
    title: 'Cliente | Núcleo',
    loadComponent: () => import('./cliente-detalle.page.js').then((m) => m.ClienteDetallePage),
  },
  {
    path: '',
    loadComponent: () => import('./clientes.page.js').then((m) => m.ClientesPage),
    title: 'Clientes | Núcleo',
  },
];
