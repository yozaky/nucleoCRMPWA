import type { AccesoService } from './acceso.service.js';

export const SECCIONES_VENTAS = [
  { clave: 'cotizaciones', titulo: 'Cotizaciones' },
  { clave: 'pedidos', titulo: 'Pedidos' },
  { clave: 'notas-venta', titulo: 'Notas de venta' },
] as const;

export type SeccionVentas = (typeof SECCIONES_VENTAS)[number];

/** Refleja las guardas vigentes de consulta; no autoriza escrituras. */
export function seccionesVentas(acceso: AccesoService): readonly SeccionVentas[] {
  if (
    !acceso.permite({ permiso: 'ventas.ver', capacidad: 'ventas', consulta: true }) ||
    !acceso.permite({ permiso: 'clientes.ver', consulta: true })
  )
    return [];
  const perfil = acceso.sesion()?.perfil ?? acceso.local();
  return perfil?.membresia.rol === 'caja_almacen'
    ? SECCIONES_VENTAS.filter((seccion) => seccion.clave === 'notas-venta')
    : SECCIONES_VENTAS;
}

export function rutaDeVentas(url: string, base = ''): boolean {
  const ruta = url.split(/[?#]/)[0] ?? '';
  return ruta === `${base}/ventas` || ruta.startsWith(`${base}/ventas/`);
}
