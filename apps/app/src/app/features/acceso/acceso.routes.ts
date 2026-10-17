import type { Routes } from '@angular/router';
export const rutasAcceso: Routes = [
  {
    path: '',
    loadComponent: () => import('./login.page.js').then((m) => m.LoginPage),
    title: 'Iniciar sesión | Núcleo',
  },
];
