import { inject } from '@angular/core';
import { Router, type CanMatchFn } from '@angular/router';
import { AccesoService, type RequisitoAcceso } from './acceso.service.js';
import { BASE_NAVEGACION } from './destinos.js';

/** CanMatch comprueba el acceso antes de descargar las rutas de cada módulo. */
export function exigirAcceso(requisito: RequisitoAcceso = {}): CanMatchFn {
  return () => {
    const motivo = inject(AccesoService).motivoDenegacion(requisito);
    if (!motivo) return true;
    return inject(Router).createUrlTree(
      [motivo === 'sesion' ? '/acceso' : `${inject(BASE_NAVEGACION)}/sin-acceso`],
      {
        queryParams: motivo === 'sesion' ? null : { motivo },
      },
    );
  };
}
