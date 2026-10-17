import type { Routes } from '@angular/router';
export const rutasAcceso: Routes = [
  {
    path: 'registro',
    loadComponent: () => import('./registro.page.js').then((m) => m.RegistroPage),
    title: 'Crear cuenta y negocio | Núcleo',
  },
  {
    path: '',
    loadComponent: () => import('./login.page.js').then((m) => m.LoginPage),
    title: 'Iniciar sesión | Núcleo',
  },
];
