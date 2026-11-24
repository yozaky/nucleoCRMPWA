import type { Routes } from '@angular/router';
export const rutasAcceso: Routes = [
  {
    path: 'olvide-password',
    loadComponent: () => import('./solicitar-enlace.page.js').then((m) => m.SolicitarEnlacePage),
    data: { modo: 'recuperar' },
    title: 'Recuperar contraseña | Núcleo',
  },
  {
    path: 'reenviar',
    loadComponent: () => import('./solicitar-enlace.page.js').then((m) => m.SolicitarEnlacePage),
    data: { modo: 'verificar' },
    title: 'Reenviar verificación | Núcleo',
  },
  {
    path: 'verificar',
    loadComponent: () => import('./confirmar-enlace.page.js').then((m) => m.ConfirmarEnlacePage),
    data: { modo: 'verificar' },
    title: 'Verificar correo | Núcleo',
  },
  {
    path: 'restablecer',
    loadComponent: () => import('./confirmar-enlace.page.js').then((m) => m.ConfirmarEnlacePage),
    data: { modo: 'restablecer' },
    title: 'Restablecer contraseña | Núcleo',
  },
  {
    path: 'invitacion',
    loadComponent: () => import('./invitacion.page.js').then((m) => m.InvitacionPage),
    title: 'Aceptar invitación | Núcleo',
  },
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
