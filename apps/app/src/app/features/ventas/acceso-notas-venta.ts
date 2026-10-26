import { inject } from '@angular/core';
import { Router, type CanMatchFn } from '@angular/router';
import { AccesoService } from '../../core/acceso.service.js';
import { BASE_NAVEGACION } from '../../core/destinos.js';
import { ACCESO_NOTAS_VENTA, ESCRITURA_NOTAS_VENTA } from './cliente-notas-venta.js';
/** Autoriza captura e intención de emisión en outbox con derechos guardados. */
export function permiteCapturarNotaLocal(acceso: AccesoService): boolean {
  return (
    (acceso.sesion()?.suscripcion.modo ?? acceso.local()?.modo) === 'escritura' &&
    acceso.permite({ permiso: 'ventas.emitir', capacidad: 'ventas', consulta: true }) &&
    acceso.permite({ permiso: 'ventas.ver', consulta: true }) &&
    acceso.permite({ permiso: 'clientes.ver', consulta: true })
  );
}
export function exigirNotasVenta(escritura = false): CanMatchFn {
  return () => {
    const acceso = inject(AccesoService);
    let motivo = acceso.motivoDenegacion(ACCESO_NOTAS_VENTA);
    if (!motivo && !acceso.permite({ permiso: 'clientes.ver' })) motivo = 'permiso';
    if (!motivo && escritura && !permiteCapturarNotaLocal(acceso))
      motivo = acceso.motivoDenegacion(ESCRITURA_NOTAS_VENTA) ?? 'permiso';
    return motivo
      ? inject(Router).createUrlTree(
          [motivo === 'sesion' ? '/acceso' : `${inject(BASE_NAVEGACION)}/sin-acceso`],
          { queryParams: motivo === 'sesion' ? null : { motivo } },
        )
      : true;
  };
}
