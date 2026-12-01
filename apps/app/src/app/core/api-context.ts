import { HttpContextToken } from '@angular/common/http';
import { InjectionToken, inject } from '@angular/core';
import { version } from '../../../package.json';
import { ES_NATIVO } from './refresh-store.js';
import { leerConfiguracionNativa, origenNativo } from './configuracion-nativa.js';

export const APP_VERSION = new InjectionToken<string>('APP_VERSION', { factory: () => version });

declare const NU_APP_REVISION: string | undefined;
declare const NU_APP_CONSTRUIDO_EN: string | undefined;

// El build de producción fija estos valores en el JavaScript que abre cada dispositivo.
export const APP_REVISION = typeof NU_APP_REVISION === 'string' ? NU_APP_REVISION : 'sin-revision';
export const APP_CONSTRUIDO_EN =
  typeof NU_APP_CONSTRUIDO_EN === 'string' ? NU_APP_CONSTRUIDO_EN : null;

/** Vacío en web (mismo origen); Android lo configura con el origen HTTPS del servidor. */
export const API_ORIGIN = new InjectionToken<string>('API_ORIGIN', {
  factory: () => (inject(ES_NATIVO) ? origenNativo(leerConfiguracionNativa()) : ''),
});
export const PETICION_PUBLICA = new HttpContextToken<boolean>(() => false);
export const ERROR_SILENCIOSO = new HttpContextToken<boolean>(() => false);

export function urlApi(origen: string, ruta: string): string {
  if (!/^\/(?:[A-Za-z0-9_-]+\/?)+$/.test(ruta)) {
    throw new Error('Usa una ruta del API sin origen, consulta ni fragmento.');
  }
  if (origen && !/^https:\/\/[^/?#@]+$/.test(origen)) {
    throw new Error('El origen del API debe ser HTTPS y no incluir ruta ni credenciales.');
  }
  return `${origen}/api/v1${ruta}`;
}

export function esPeticionApi(url: string, origen: string): boolean {
  const base = `${origen}/api/v1/`;
  return url.startsWith(base) && /^\/(?:[A-Za-z0-9_-]+\/?)+$/.test(url.slice(base.length - 1));
}
