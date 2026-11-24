import { InjectionToken } from '@angular/core';
import type { RequisitoAcceso } from './acceso.service.js';
import { TEXTOS_INTERFAZ } from './textos-interfaz.js';

export const BASE_NAVEGACION = new InjectionToken<string>('Base de navegación', {
  providedIn: 'root',
  factory: () => '',
});
export const AVISO_NAVEGACION = new InjectionToken<string>('Aviso de navegación', {
  providedIn: 'root',
  factory: () => '',
});

export interface Destino {
  ruta: string;
  titulo: string;
  tituloCorto?: string;
  icono: string;
  movil: boolean;
  acceso: RequisitoAcceso;
  /** Grupo del menú lateral; los rótulos se muestran solo en escritorio. */
  grupo: 'Operación' | 'Catálogo' | 'Sistema';
}

/** Recibe únicamente destinos ya autorizados por AccesoService. */
export function navegacionMovil(destinos: readonly Destino[]): {
  visibles: readonly Destino[];
  mas: boolean;
} {
  if (destinos.length <= 5) return { visibles: destinos, mas: false };
  const prioridad = [
    ...destinos.filter((destino) => destino.movil),
    ...destinos.filter((destino) => !destino.movil),
  ];
  return { visibles: prioridad.slice(0, 4), mas: true };
}

export const DESTINOS: readonly Destino[] = [
  {
    ruta: 'inicio',
    titulo: 'Inicio',
    icono: 'home-outline',
    movil: true,
    grupo: 'Operación',
    acceso: {},
  },
  {
    ruta: 'clientes',
    titulo: 'Clientes',
    icono: 'people-outline',
    movil: true,
    grupo: 'Operación',
    acceso: { permiso: 'clientes.ver', capacidad: 'crm', consulta: true },
  },
  {
    ruta: 'ventas',
    titulo: 'Ventas',
    icono: 'receipt-outline',
    movil: true,
    grupo: 'Operación',
    acceso: { permiso: 'ventas.ver', capacidad: 'ventas', consulta: true },
  },
  {
    ruta: 'cobranza',
    titulo: TEXTOS_INTERFAZ.cobranza.titulo,
    icono: 'wallet-outline',
    movil: true,
    grupo: 'Operación',
    acceso: { permiso: 'cobranza.ver', capacidad: 'ventas', consulta: true },
  },
  {
    ruta: 'panel',
    titulo: TEXTOS_INTERFAZ.panel.titulo,
    icono: 'stats-chart-outline',
    movil: false,
    grupo: 'Operación',
    acceso: { permiso: 'panel.ver', capacidad: 'panel', consulta: true },
  },
  {
    ruta: 'productos',
    titulo: 'Productos',
    icono: 'pricetags-outline',
    movil: false,
    grupo: 'Catálogo',
    acceso: {
      permiso: 'inventario.ver',
      algunaCapacidad: ['crm', 'ventas', 'inventario'],
      consulta: true,
    },
  },
  {
    ruta: 'inventario',
    titulo: 'Inventario',
    icono: 'archive-outline',
    movil: false,
    grupo: 'Catálogo',
    acceso: { permiso: 'inventario.ver', capacidad: 'inventario', consulta: true },
  },
  {
    ruta: 'tareas',
    titulo: 'Tareas',
    icono: 'checkmark-done-outline',
    movil: false,
    grupo: 'Catálogo',
    acceso: { permiso: 'crm.tareas', capacidad: 'crm_avanzado', consulta: true },
  },
  {
    ruta: 'oportunidades',
    titulo: TEXTOS_INTERFAZ.oportunidades.titulo,
    icono: 'trending-up-outline',
    movil: false,
    grupo: 'Catálogo',
    acceso: { permiso: 'crm.oportunidades', capacidad: 'crm_avanzado', consulta: true },
  },
  {
    ruta: 'importar',
    titulo: 'Importar datos',
    icono: 'download-outline',
    movil: false,
    grupo: 'Sistema',
    acceso: { permiso: 'importar.ejecutar', capacidad: 'importar_excel', escritura: true },
  },
  {
    ruta: 'notificaciones',
    titulo: 'Notificaciones',
    icono: 'notifications-outline',
    movil: false,
    grupo: 'Sistema',
    acceso: { consulta: true },
  },
  {
    ruta: 'sincronizacion',
    titulo: TEXTOS_INTERFAZ.sincronizacion.titulo,
    tituloCorto: TEXTOS_INTERFAZ.sincronizacion.tituloCorto,
    icono: 'sync-outline',
    movil: false,
    grupo: 'Sistema',
    acceso: {},
  },
  {
    ruta: 'ajustes',
    titulo: 'Ajustes',
    icono: 'settings-outline',
    movil: false,
    grupo: 'Sistema',
    acceso: {},
  },
];
