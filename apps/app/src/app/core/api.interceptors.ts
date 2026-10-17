import type { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, mergeMap, throwError } from 'rxjs';
import { API_ORIGIN, APP_VERSION, esPeticionApi } from './api-context.js';
import { normalizarErrorApi } from './api-error.js';

export const versionInterceptor: HttpInterceptorFn = (peticion, siguiente) => {
  if (!esPeticionApi(peticion.url, inject(API_ORIGIN))) return siguiente(peticion);
  return siguiente(peticion.clone({ setHeaders: { 'X-App-Version': inject(APP_VERSION) } }));
};

export const errorApiInterceptor: HttpInterceptorFn = (peticion, siguiente) => {
  if (!esPeticionApi(peticion.url, inject(API_ORIGIN))) return siguiente(peticion);
  return siguiente(peticion).pipe(
    catchError((error: unknown) =>
      from(normalizarErrorApi(error)).pipe(mergeMap((fallo) => throwError(() => fallo))),
    ),
  );
};
