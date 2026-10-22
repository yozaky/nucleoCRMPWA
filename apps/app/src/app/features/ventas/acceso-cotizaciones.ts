import { inject } from '@angular/core';
import { Router, type CanMatchFn } from '@angular/router';
import { AccesoService } from '../../core/acceso.service.js';
import { BASE_NAVEGACION } from '../../core/destinos.js';
import { ACCESO_COTIZACIONES, ESCRITURA_COTIZACIONES } from './cliente-cotizaciones.js';
/** Autoriza capturas en outbox; nunca habilita comandos privados HTTP sin sesión. */
export function permiteCotizarLocal(acceso: AccesoService): boolean {
  const p = acceso.sesion()?.perfil ?? acceso.local();
  return (
    !!p &&
    p.membresia.rol !== 'caja_almacen' &&
    (acceso.sesion()?.suscripcion.modo ?? acceso.local()?.modo) === 'escritura' &&
    acceso.permite({ permiso: 'ventas.cotizar', capacidad: 'ventas', consulta: true }) &&
    acceso.permite({ permiso: 'ventas.ver', consulta: true }) &&
    acceso.permite({ permiso: 'clientes.ver', consulta: true })
  );
}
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
    if (!motivo && escritura && !permiteCotizarLocal(acceso))
      motivo = acceso.motivoDenegacion(ESCRITURA_COTIZACIONES) ?? 'permiso';
    return motivo
      ? inject(Router).createUrlTree(
          [motivo === 'sesion' ? '/acceso' : `${inject(BASE_NAVEGACION)}/sin-acceso`],
          { queryParams: motivo === 'sesion' ? null : { motivo } },
        )
      : true;
  };
}
