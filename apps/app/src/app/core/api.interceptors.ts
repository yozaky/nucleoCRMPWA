import type { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, mergeMap, throwError } from 'rxjs';
import { API_ORIGIN, APP_VERSION, ERROR_SILENCIOSO, esPeticionApi } from './api-context.js';
import { normalizarErrorApi } from './api-error.js';
import { AvisosService } from './avisos.service.js';

export const versionInterceptor: HttpInterceptorFn = (peticion, siguiente) => {
  if (!esPeticionApi(peticion.url, inject(API_ORIGIN))) return siguiente(peticion);
  return siguiente(peticion.clone({ setHeaders: { 'X-App-Version': inject(APP_VERSION) } }));
};

export const errorApiInterceptor: HttpInterceptorFn = (peticion, siguiente) => {
  if (!esPeticionApi(peticion.url, inject(API_ORIGIN))) return siguiente(peticion);
  const avisos = inject(AvisosService);
  return siguiente(peticion).pipe(
    catchError((error: unknown) =>
      from(normalizarErrorApi(error)).pipe(
        mergeMap((fallo) => {
          if (!peticion.context.get(ERROR_SILENCIOSO)) avisos.mostrar(fallo);
          return throwError(() => fallo);
        }),
      ),
    ),
  );
};
