import { inject } from '@angular/core';
import { Router, type CanMatchFn } from '@angular/router';
import { AccesoService } from '../../core/acceso.service.js';
import { BASE_NAVEGACION } from '../../core/destinos.js';
export function permiteCobrarLocal(acceso: AccesoService): boolean {
  return (
    (acceso.sesion()?.suscripcion.modo ?? acceso.local()?.modo) === 'escritura' &&
    acceso.permite({ permiso: 'cobranza.cobrar', capacidad: 'ventas', consulta: true }) &&
    (['cobranza.ver', 'ventas.ver', 'clientes.ver'] as const).every((permiso) =>
      acceso.permite({ permiso, consulta: true }),
    )
  );
}
export const exigirCobroLocal: CanMatchFn = () => {
  const acceso = inject(AccesoService);
  if (permiteCobrarLocal(acceso)) return true;
  const motivo =
    acceso.motivoDenegacion({ permiso: 'cobranza.cobrar', capacidad: 'ventas', consulta: true }) ??
    'suscripcion';
  return inject(Router).createUrlTree(
    [motivo === 'sesion' ? '/acceso' : `${inject(BASE_NAVEGACION)}/sin-acceso`],
    { queryParams: motivo === 'sesion' ? null : { motivo } },
  );
};
