import { inject } from '@angular/core';
import { Router, type CanMatchFn } from '@angular/router';
import { AccesoService } from '../../core/acceso.service.js';
import { BASE_NAVEGACION } from '../../core/destinos.js';
import { ACCESO_COTIZACIONES, ESCRITURA_COTIZACIONES } from './cliente-cotizaciones.js';
export function exigirCotizaciones(escritura = false): CanMatchFn {
  return () => {
    const acceso = inject(AccesoService);
    let motivo = acceso.motivoDenegacion(ACCESO_COTIZACIONES);
    if (
      !motivo &&
      (!acceso.permite({ permiso: 'clientes.ver' }) ||
        (acceso.sesion()?.perfil ?? acceso.local())?.membresia.rol === 'caja_almacen')
    )
      motivo = 'permiso';
    if (!motivo && escritura) motivo = acceso.motivoDenegacion(ESCRITURA_COTIZACIONES);
    return motivo
      ? inject(Router).createUrlTree(
          [motivo === 'sesion' ? '/acceso' : `${inject(BASE_NAVEGACION)}/sin-acceso`],
          { queryParams: motivo === 'sesion' ? null : { motivo } },
        )
      : true;
  };
}
