import { afterEach, describe, expect, it } from 'vitest';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { DESTINOS, navegacionMovil } from './destinos.js';

afterEach(() => globalThis.sessionStorage.removeItem('nu_diseno_rol'));

describe('navegación con los permisos reales de cada rol', () => {
  it.each([
    ['dueno', 13, true, true],
    ['vendedor', 12, false, true],
    ['caja_almacen', 9, false, false],
    ['contador', 10, false, false],
  ] as const)(
    '%s conserva sus destinos y alcanza Ajustes y guardado',
    (rol, cantidad, importar, crm) => {
      globalThis.sessionStorage.setItem('nu_diseno_rol', rol);
      const acceso = crearAccesoDiseno();
      const destinos = DESTINOS.filter((d) => acceso.permite(d.acceso));
      const rutas = destinos.map((d) => d.ruta);
      expect(destinos).toHaveLength(cantidad);
      expect(rutas.includes('importar')).toBe(importar);
      expect(rutas.includes('oportunidades')).toBe(crm);
      expect(rutas.includes('tareas')).toBe(crm);
      expect(rutas).toEqual(expect.arrayContaining(['ajustes', 'sincronizacion']));
      const movil = navegacionMovil(destinos);
      expect(movil.mas).toBe(true);
      expect(movil.visibles).toHaveLength(4);
      expect(movil.visibles.every((d) => acceso.permite(d.acceso))).toBe(true);
    },
  );

  it('retira módulos al perder capacidades sin deducirlas del rol dueño', () => {
    const acceso = crearAccesoDiseno();
    const sesion = acceso.sesion();
    if (!sesion) throw new Error('Falta la sesión sintética.');
    acceso.confirmar(sesion.perfil, { ...sesion.suscripcion, capacidades: ['crm'] });
    const rutas = DESTINOS.filter((d) => acceso.permite(d.acceso)).map((d) => d.ruta);
    for (const ruta of ['ventas', 'inventario', 'panel']) expect(rutas).not.toContain(ruta);
    expect(rutas).toContain('clientes');
    expect(rutas).toContain('ajustes');
  });

  it('el modo exportación deja destinos directos sin Más y perder la sesión vacía el menú', () => {
    const acceso = crearAccesoDiseno();
    const sesion = acceso.sesion();
    if (!sesion) throw new Error('Falta la sesión sintética.');
    acceso.confirmar(sesion.perfil, { ...sesion.suscripcion, modo: 'exportacion' });
    const destinos = DESTINOS.filter((d) => acceso.permite(d.acceso));
    expect(navegacionMovil(destinos).mas).toBe(false);
    expect(destinos.map((d) => d.ruta)).toEqual(['inicio', 'sincronizacion', 'ajustes']);
    acceso.limpiar();
    expect(DESTINOS.filter((d) => acceso.permite(d.acceso))).toEqual([]);
  });

  it('conserva el perfil predeterminado ante un rol desconocido en la galería', () => {
    globalThis.sessionStorage.setItem('nu_diseno_rol', 'rol-inexistente');
    expect(crearAccesoDiseno().sesion()?.perfil.membresia.rol).toBe('dueno');
  });
});
