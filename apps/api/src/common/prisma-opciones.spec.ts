import { opcionesConexionAplicacion } from './prisma.js';

const local = 'postgresql://nucleo_app:clave@localhost:5432/nucleo_dev';
const remota =
  'postgresql://nucleo_app.ref:clave@aws-1-us-east-1.pooler.supabase.com:6543/nucleo_prod';

describe('opciones de conexión del cliente de aplicación', () => {
  it('no pasa parámetros de arranque: Supavisor en modo transacción los rechaza', () => {
    for (const conexion of [local, remota]) {
      expect(opcionesConexionAplicacion(conexion).options).toBeUndefined();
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
