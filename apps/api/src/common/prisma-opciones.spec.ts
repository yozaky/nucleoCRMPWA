import { opcionesConexionAplicacion } from './prisma.js';

const local = 'postgresql://nucleo_app:clave@localhost:5432/nucleo_dev';
const remota =
  'postgresql://nucleo_app.ref:clave@aws-1-us-east-1.pooler.supabase.com:6543/nucleo_prod';

describe('opciones de conexión del cliente de aplicación', () => {
  it('fija la sesión en UTC para que las fechas sin zona no hereden la del sistema', () => {
    for (const conexion of [local, remota]) {
      const opciones = opcionesConexionAplicacion(conexion);
      expect(opciones.options).toBe('-c timezone=UTC');
    }
  });

  it('exige TLS fuera de la red local y no dentro', () => {
    expect(opcionesConexionAplicacion(remota).ssl).toBeDefined();
    expect(opcionesConexionAplicacion(local).ssl).toBeUndefined();
  });

  it('rechaza cadenas ajenas al rol de aplicación', () => {
    expect(() =>
      opcionesConexionAplicacion('postgresql://postgres:clave@localhost:5432/nucleo_dev'),
    ).toThrow('nucleo_app');
  });
});
