import { expect, it } from 'vitest';
import { crearAccesoDiseno } from '../../dev/acceso-diseno.js';
import { permiteCobrarLocal } from './acceso-cobro-local.js';
it('autoriza captura local con derechos guardados y bloquea tras cerrar sesión', () => {
  const a = crearAccesoDiseno(),
    s = a.sesion()!;
  a.confirmarLocal({
    usuario: { id: s.perfil.usuario.id },
    empresa: { id: s.perfil.empresa.id },
    membresia: s.perfil.membresia,
    permisos: s.perfil.permisos,
    capacidades: s.suscripcion.capacidades,
    modo: 'escritura',
    verificada_en: new Date().toISOString(),
  });
  expect(permiteCobrarLocal(a)).toBe(true);
  a.limpiar();
  expect(permiteCobrarLocal(a)).toBe(false);
});
it.each(['cobranza.cobrar', 'cobranza.ver', 'ventas.ver', 'clientes.ver'])(
  'exige %s para capturar',
  (clave) => {
    const a = crearAccesoDiseno(),
      s = a.sesion()!;
    a.confirmar(
      { ...s.perfil, permisos: s.perfil.permisos.filter((p) => p.clave !== clave) },
      s.suscripcion,
    );
    expect(permiteCobrarLocal(a)).toBe(false);
  },
);
it('bloquea plan sin ventas y suscripción de lectura', () => {
  expect(permiteCobrarLocal(crearAccesoDiseno(true))).toBe(false);
  const a = crearAccesoDiseno(),
    s = a.sesion()!;
  a.confirmar(s.perfil, { ...s.suscripcion, modo: 'lectura' });
  expect(permiteCobrarLocal(a)).toBe(false);
});
