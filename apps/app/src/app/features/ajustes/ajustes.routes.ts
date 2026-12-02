import type { Routes } from '@angular/router';
import { exigirAcceso } from '../../core/acceso.guard.js';
import type { EquipoPage } from './equipo.page.js';
export const rutasAjustes: Routes = [
  {
    path: 'negocio',
    title: 'Negocio activo | Núcleo',
    loadComponent: () => import('./negocio.page.js').then((m) => m.NegocioAjustesPage),
  },
  {
    path: 'incidentes/:id',
    title: 'Incidente de seguridad | Núcleo',
    canMatch: [exigirAcceso({ permiso: 'privacidad.administrar', consulta: true })],
    canDeactivate: [
      (p: import('./incidente-detalle.page.js').IncidenteDetallePage) => p.puedeSalir(),
    ],
    loadComponent: () => import('./incidente-detalle.page.js').then((m) => m.IncidenteDetallePage),
  },
  {
    path: 'incidentes',
    title: 'Incidentes de seguridad | Núcleo',
    canMatch: [exigirAcceso({ permiso: 'privacidad.administrar', consulta: true })],
    canDeactivate: [(p: import('./incidentes.page.js').IncidentesPage) => p.puedeSalir()],
    loadComponent: () => import('./incidentes.page.js').then((m) => m.IncidentesPage),
  },
  {
    path: 'bitacora',
    title: 'Bitácora del negocio | Núcleo',
    canMatch: [exigirAcceso({ permiso: 'bitacora.ver', consulta: true })],
    loadComponent: () => import('./bitacora.page.js').then((m) => m.BitacoraPage),
  },
  {
    path: 'solicitudes-datos/:id',
    canDeactivate: [(p: import('./arco-detalle.page.js').ArcoDetallePage) => p.puedeSalir()],
    title: 'Solicitud de datos | Núcleo',
    canMatch: [exigirAcceso({ permiso: 'privacidad.administrar', consulta: true })],
    loadComponent: () => import('./arco-detalle.page.js').then((m) => m.ArcoDetallePage),
  },
  {
    path: 'solicitudes-datos',
    title: 'Solicitudes de datos | Núcleo',
    canMatch: [exigirAcceso({ permiso: 'privacidad.administrar', consulta: true })],
    canDeactivate: [(p: import('./arco-lista.page.js').ArcoListaPage) => p.puedeSalir()],
    loadComponent: () => import('./arco-lista.page.js').then((m) => m.ArcoListaPage),
  },
  {
    path: 'aviso-negocio',
    title: 'Aviso del negocio | Núcleo',
    canMatch: [exigirAcceso({ permiso: 'privacidad.administrar', consulta: true })],
    canDeactivate: [(p: import('./aviso-negocio.page.js').AvisoNegocioPage) => p.puedeSalir()],
    loadComponent: () => import('./aviso-negocio.page.js').then((m) => m.AvisoNegocioPage),
  },
  {
    path: 'avisos',
    title: 'Avisos del dispositivo | Núcleo',
    loadComponent: () => import('./push.page.js').then((m) => m.PushPage),
  },
  {
    path: 'tema',
    title: 'Tema y apariencia | Núcleo',
    loadComponent: () => import('./tema.page.js').then((m) => m.TemaAjustesPage),
  },
  {
    path: 'cobranza',
    title: 'Recordatorios de cobro | Núcleo',
    canMatch: [exigirAcceso({ permiso: 'plan.administrar', capacidad: 'ventas', consulta: true })],
    loadComponent: () =>
      import('./configuracion-cobranza.page.js').then((m) => m.ConfiguracionCobranzaPage),
  },
  {
    path: 'equipo',
    title: 'Equipo | Núcleo',
    canMatch: [exigirAcceso({ permiso: 'usuarios.administrar', consulta: true })],
    canDeactivate: [(componente: EquipoPage) => componente.puedeSalir()],
    loadComponent: () => import('./equipo.page.js').then((m) => m.EquipoPage),
  },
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
