import { InjectionToken } from '@angular/core';
import type { RequisitoAcceso } from './acceso.service.js';

export const BASE_NAVEGACION = new InjectionToken<string>('Base de navegación', {
  providedIn: 'root',
  factory: () => '',
});
export const AVISO_NAVEGACION = new InjectionToken<string>('Aviso de navegación', {
  providedIn: 'root',
  factory: () => '',
});

interface Destino {
  ruta: string;
  titulo: string;
  icono: string;
  movil: boolean;
  acceso: RequisitoAcceso;
}

export const DESTINOS: readonly Destino[] = [
  { ruta: 'inicio', titulo: 'Inicio', icono: 'home-outline', movil: true, acceso: {} },
  {
    ruta: 'clientes',
    titulo: 'Clientes',
    icono: 'people-outline',
    movil: true,
    acceso: { permiso: 'clientes.ver', capacidad: 'crm', consulta: true },
  },
  {
    ruta: 'ventas',
    titulo: 'Ventas',
    icono: 'document-text-outline',
    movil: true,
    acceso: { permiso: 'ventas.ver', capacidad: 'ventas', consulta: true },
  },
  {
    ruta: 'cobranza',
    titulo: 'Cobranza',
    icono: 'wallet-outline',
    movil: true,
    acceso: { permiso: 'cobranza.ver', capacidad: 'ventas', consulta: true },
  },
  {
    ruta: 'productos',
    titulo: 'Productos',
    icono: 'cube-outline',
    movil: false,
    acceso: {
      permiso: 'inventario.ver',
      algunaCapacidad: ['crm', 'ventas', 'inventario'],
      consulta: true,
    },
  },
  {
    ruta: 'inventario',
    titulo: 'Inventario',
    icono: 'cube-outline',
    movil: false,
    acceso: { permiso: 'inventario.ver', capacidad: 'inventario', consulta: true },
  },
  {
    ruta: 'importar',
    titulo: 'Importar datos',
    icono: 'document-text-outline',
    movil: false,
    acceso: { permiso: 'importar.ejecutar', capacidad: 'importar_excel', escritura: true },
  },
  { ruta: 'ajustes', titulo: 'Ajustes', icono: 'settings-outline', movil: false, acceso: {} },
  {
    ruta: 'notificaciones',
    titulo: 'Notificaciones',
    icono: 'document-text-outline',
    movil: false,
    acceso: { consulta: true },
  },
  {
    ruta: 'tareas',
    titulo: 'Tareas',
    icono: 'document-text-outline',
    movil: false,
    acceso: { permiso: 'crm.tareas', capacidad: 'crm_avanzado', consulta: true },
  },
  {
    ruta: 'sincronizacion',
    titulo: 'Sincronización',
    icono: 'sync-outline',
    movil: false,
    acceso: {},
  },
  {
    ruta: 'oportunidades',
    titulo: 'Oportunidades',
    icono: 'people-outline',
    movil: false,
    acceso: { permiso: 'crm.oportunidades', capacidad: 'crm_avanzado', consulta: true },
  },
];
