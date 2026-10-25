import type { Routes } from '@angular/router';
import { exigirAcceso } from '../../core/acceso.guard.js';
export const rutasAjustes: Routes = [
  {
    path: 'plan',
    title: 'Plan y uso | Núcleo',
    canMatch: [exigirAcceso({ permiso: 'plan.administrar' })],
    loadComponent: () => import('./plan.page.js').then((m) => m.PlanPage),
  },
  {
    path: 'privacidad',
    loadComponent: () => import('./documentos.page.js').then((m) => m.DocumentosAjustesPage),
    data: { tipo: 'privacidad' },
    title: 'Aviso de privacidad | Núcleo',
  },
  {
    path: 'terminos',
    loadComponent: () => import('./documentos.page.js').then((m) => m.DocumentosAjustesPage),
    data: { tipo: 'terminos' },
    title: 'Términos y encargo | Núcleo',
  },
  {
    path: '',
    loadComponent: () => import('./ajustes.page.js').then((m) => m.AjustesPage),
    title: 'Ajustes | Núcleo',
  },
];
