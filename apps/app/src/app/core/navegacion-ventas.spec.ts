import { afterEach, describe, expect, it } from 'vitest';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { rutaDeVentas, seccionesVentas } from './navegacion-ventas.js';

afterEach(() => globalThis.sessionStorage.removeItem('nu_diseno_rol'));

describe('navegación contextual de ventas', () => {
  it.each(['dueno', 'vendedor', 'contador'])(
    '%s conserva consulta de los tres documentos',
    (rol) => {
      globalThis.sessionStorage.setItem('nu_diseno_rol', rol);
      expect(seccionesVentas(crearAccesoDiseno()).map((s) => s.clave)).toEqual([
        'cotizaciones',
        'pedidos',
        'notas-venta',
      ]);
    },
  );

  it('Caja solo muestra notas, como las guardas de consulta actuales', () => {
    globalThis.sessionStorage.setItem('nu_diseno_rol', 'caja_almacen');
    expect(seccionesVentas(crearAccesoDiseno()).map((s) => s.clave)).toEqual(['notas-venta']);
  });

  it('no presenta documentos si faltan capacidad o acceso al cliente', () => {
    expect(seccionesVentas(crearAccesoDiseno(true))).toEqual([]);
    const acceso = crearAccesoDiseno();
    const sesion = acceso.sesion();
    if (!sesion) throw new Error('Falta la sesión sintética.');
    acceso.confirmar(
      {
        ...sesion.perfil,
        permisos: sesion.perfil.permisos.filter((p) => p.clave !== 'clientes.ver'),
      },
      sesion.suscripcion,
    );
    expect(seccionesVentas(acceso)).toEqual([]);
  });

  it('reconoce rutas anidadas conservando base, consulta y fragmento', () => {
    expect(rutaDeVentas('/ventas')).toBe(true);
    expect(rutaDeVentas('/ventas-ajenas')).toBe(false);
    expect(rutaDeVentas('/dev/navegacion/ventas/pedidos', '/dev/navegacion')).toBe(true);
    expect(rutaDeVentas('/ventas/cotizaciones/123/editar?q=uno#campo')).toBe(true);
    expect(rutaDeVentas('/ventas-ajenas/pedidos')).toBe(false);
    expect(rutaDeVentas('/clientes')).toBe(false);
  });
});
