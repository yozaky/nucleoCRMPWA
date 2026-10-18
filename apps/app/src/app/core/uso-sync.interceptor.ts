import { HttpEventType, type HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { defer, tap } from 'rxjs';
import { API_ORIGIN } from './api-context.js';
import { UsoDatosService } from './uso-datos.service.js';

/** Después de auth: cuenta cada intento HTTP, incluida la repetición tras renovar. */
export const usoSyncInterceptor: HttpInterceptorFn = (peticion, siguiente) => {
  const origen = inject(API_ORIGIN);
  if (peticion.method !== 'POST' || peticion.url !== `${origen}/api/v1/sync/push`)
    return siguiente(peticion);
  const uso = inject(UsoDatosService);
  return defer(() => {
    let contado = false;
    return siguiente(peticion).pipe(
      tap((evento) => {
        if (evento.type !== HttpEventType.Sent || contado) return;
        contado = true;
        try {
          const cuerpo = peticion.serializeBody();
          if (typeof cuerpo === 'string')
            void uso.registrarEnvio(new TextEncoder().encode(cuerpo).byteLength).catch(() => {});
        } catch {
          // Una falla de medición nunca impide sincronizar. No se conservan cuerpo ni cabeceras.
        }
      }),
    );
  });
};
