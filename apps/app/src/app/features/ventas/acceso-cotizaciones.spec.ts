import { expect, it } from 'vitest';
import { crearAccesoDiseno } from '../../dev/acceso-diseno.js';
import { permiteCotizarLocal } from './acceso-cotizaciones.js';
it('la lectura restaurada admite capturas de cotización sin habilitar escritura HTTP', () => {
  const a = crearAccesoDiseno(),
    s = a.sesion()!;
  a.confirmarLocal({
    ...s.perfil,
    capacidades: s.suscripcion.capacidades,
    modo: 'escritura',
    verificada_en: new Date().toISOString(),
  });
  expect(permiteCotizarLocal(a)).toBe(true);
  expect(a.permite({ escritura: true })).toBe(false);
});
it('consulta, exportación, pérdida de capacidad o de permiso impiden nuevas capturas', () => {
  for (const modo of ['lectura', 'exportacion'] as const) {
    const a = crearAccesoDiseno(),
      s = a.sesion()!;
    a.confirmar(s.perfil, { ...s.suscripcion, modo });
    expect(permiteCotizarLocal(a)).toBe(false);
  }
  const a = crearAccesoDiseno(),
    s = a.sesion()!;
  a.confirmar(
    { ...s.perfil, permisos: s.perfil.permisos.filter((p) => p.clave !== 'ventas.cotizar') },
    s.suscripcion,
  );
  expect(permiteCotizarLocal(a)).toBe(false);
  a.confirmar(s.perfil, { ...s.suscripcion, capacidades: [] });
  expect(permiteCotizarLocal(a)).toBe(false);
  a.limpiar();
  expect(permiteCotizarLocal(a)).toBe(false);
});
