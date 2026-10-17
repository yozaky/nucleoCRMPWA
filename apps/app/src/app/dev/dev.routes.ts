import type { Routes } from '@angular/router';
import { AccesoService } from '../core/acceso.service.js';
import { BASE_NAVEGACION, DESTINOS } from '../core/destinos.js';
import { crearAccesoDiseno } from './acceso-diseno.js';

export const rutasDesarrollo: Routes = [
  {
    path: 'dev/navegacion',
    providers: [
      { provide: AccesoService, useFactory: crearAccesoDiseno },
      { provide: BASE_NAVEGACION, useValue: '/dev/navegacion' },
    ],
    loadComponent: () => import('../core/layout.component.js').then((m) => m.LayoutComponent),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'mas' },
      {
        path: 'mas',
        title: 'Más | Núcleo',
        loadComponent: () => import('../features/mas/mas.page.js').then((m) => m.MasPage),
      },
      {
        path: 'ajustes',
        loadChildren: () =>
          import('../features/ajustes/ajustes.routes.js').then((m) => m.rutasAjustes),
      },
      ...DESTINOS.filter((destino) => destino.ruta !== 'ajustes').map((destino) => ({
        path: destino.ruta,
        title: `${destino.titulo} | Núcleo`,
        data: { titulo: destino.titulo },
        loadComponent: () =>
          import('../shared/pagina-vacia.page.js').then((m) => m.PaginaVaciaPage),
      })),
    ],
  },
  {
    path: 'dev/estilos',
    title: 'Estilos | Núcleo',
    loadComponent: () => import('./estilos.page.js').then((m) => m.EstilosPage),
  },
];
