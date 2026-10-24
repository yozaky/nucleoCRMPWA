import { expect, it } from 'vitest';
import { crearAccesoDiseno } from '../../dev/acceso-diseno.js';
import { permiteCapturarNotaLocal } from './acceso-notas-venta.js';
it('la lectura restaurada permite capturar notas sin habilitar escritura HTTP', () => {
  const a = crearAccesoDiseno(),
    s = a.sesion()!;
  a.confirmarLocal({
    ...s.perfil,
    capacidades: s.suscripcion.capacidades,
    modo: 'escritura',
    verificada_en: new Date().toISOString(),
  });
  expect(permiteCapturarNotaLocal(a)).toBe(true);
  expect(a.permite({ escritura: true })).toBe(false);
});
it('Caja captura notas aunque carezca del permiso de cotizar', () => {
  const a = crearAccesoDiseno(),
    s = a.sesion()!;
  a.confirmar(
    {
      ...s.perfil,
      membresia: { ...s.perfil.membresia, rol: 'caja_almacen' },
      permisos: s.perfil.permisos.filter((p) => p.clave !== 'ventas.cotizar'),
    },
    s.suscripcion,
  );
  expect(permiteCapturarNotaLocal(a)).toBe(true);
});
it('consulta, exportación o pérdida de permisos y capacidad impiden capturar', () => {
  for (const modo of ['lectura', 'exportacion'] as const) {
    const a = crearAccesoDiseno(),
      s = a.sesion()!;
    a.confirmar(s.perfil, { ...s.suscripcion, modo });
    expect(permiteCapturarNotaLocal(a)).toBe(false);
  }
  for (const clave of ['ventas.emitir', 'ventas.ver', 'clientes.ver']) {
    const a = crearAccesoDiseno(),
      s = a.sesion()!;
    a.confirmar(
      { ...s.perfil, permisos: s.perfil.permisos.filter((p) => p.clave !== clave) },
      s.suscripcion,
    );
    expect(permiteCapturarNotaLocal(a)).toBe(false);
  }
  const a = crearAccesoDiseno(),
    s = a.sesion()!;
  a.confirmar(s.perfil, { ...s.suscripcion, capacidades: [] });
  expect(permiteCapturarNotaLocal(a)).toBe(false);
  a.limpiar();
  expect(permiteCapturarNotaLocal(a)).toBe(false);
});
