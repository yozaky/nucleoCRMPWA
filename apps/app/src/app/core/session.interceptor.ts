import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, defer, from, switchMap, throwError } from 'rxjs';
import { API_ORIGIN, PETICION_PUBLICA, esPeticionApi } from './api-context.js';
import { ApiError } from './api-error.js';
import { SessionService } from './session.service.js';

function es401(error: unknown): boolean {
  return (error instanceof HttpErrorResponse || error instanceof ApiError) && error.status === 401;
}

export const sessionInterceptor: HttpInterceptorFn = (peticion, siguiente) => {
  const origen = inject(API_ORIGIN);
  if (!esPeticionApi(peticion.url, origen)) return siguiente(peticion);
  const ruta = peticion.url.slice(`${origen}/api/v1`.length);
  if (
    peticion.context.get(PETICION_PUBLICA) ||
    ruta.startsWith('/auth/') ||
    ruta === '/invitaciones/aceptar' ||
    ruta === '/health'
  ) {
    return siguiente(peticion);
  }
  const sesion = inject(SessionService);
  const router = inject(Router);
  const contexto = sesion.contextoActual();
  let ultimoToken: string | undefined;
  const comprobarContexto = () => {
    if (sesion.contextoActual() !== contexto)
      throw new ApiError(
        409,
        'ESTADO_INVALIDO',
        'La sesión cambió. Revisa los datos antes de volver a intentar.',
      );
  };
  const obtenerToken = async () => {
    await sesion.restaurar();
    comprobarContexto();
    if (!sesion.tokenActual() && sesion.estado() === 'sin-sesion')
      throw new ApiError(401, 'NO_AUTENTICADO', 'Inicia sesión para continuar.');
    if (sesion.fallo()?.status === 426) throw sesion.fallo();
    const token = sesion.requiereRenovacion() ? await sesion.renovar() : sesion.tokenActual();
    comprobarContexto();
    if (!token) throw new ApiError(401, 'NO_AUTENTICADO', 'Inicia sesión para continuar.');
    ultimoToken = token;
    return token;
  };
  const enviar = (token: string) =>
    siguiente(peticion.clone({ setHeaders: { Authorization: `Bearer ${token}` } }));

  return defer(() => from(obtenerToken())).pipe(
    switchMap((token) =>
      enviar(token).pipe(
        catchError((error: unknown) => {
          if (!es401(error)) return throwError(() => error);
          comprobarContexto();
          return from(sesion.renovar(token)).pipe(
            switchMap((nuevo) => {
              comprobarContexto();
              ultimoToken = nuevo;
              // Una sola repetición conserva cuerpo, versión e Idempotency-Key.
              return enviar(nuevo);
            }),
          );
        }),
      ),
    ),
    catchError((error: unknown) =>
      from(
        (async (): Promise<never> => {
          if (es401(error) && sesion.contextoActual() === contexto) {
            await sesion.revocar(contexto, ultimoToken);
            await router.navigateByUrl('/acceso', { replaceUrl: true });
          }
          throw error;
        })(),
      ),
    ),
  );
};
