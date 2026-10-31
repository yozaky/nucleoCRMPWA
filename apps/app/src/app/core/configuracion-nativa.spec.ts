import { expect, it } from 'vitest';
import {
  origenNativo,
  fcmNativoConfigurado,
  googleClientIdNativo,
} from './configuracion-nativa.js';

it('solo una bandera booleana explícita habilita el adaptador FCM compilado', () => {
  for (const valor of [null, {}, { fcm: 'true' }, { fcm: 1 }, { fcm: false }])
    expect(fcmNativoConfigurado(valor)).toBe(false);
  expect(fcmNativoConfigurado({ fcm: true })).toBe(true);
});

it('obtiene el googleClientId configurado o cadena vacía si no existe', () => {
  for (const valor of [null, {}, { googleClientId: 123 }, { googleClientId: null }])
    expect(googleClientIdNativo(valor)).toBe('');
  expect(googleClientIdNativo({ googleClientId: 'cliente-google-123' })).toBe('cliente-google-123');
  expect(googleClientIdNativo({ googleClientId: '  cliente-con-espacios  ' })).toBe(
    'cliente-con-espacios',
  );
});

it('solo admite un origen HTTPS explícito sin credenciales ni destino de la WebView', () => {
  expect(origenNativo({ apiOrigin: 'https://api.ejemplo.invalid:8443' })).toBe(
    'https://api.ejemplo.invalid:8443',
  );
  for (const apiOrigin of [
    '',
    'http://ejemplo.invalid',
    'https://localhost',
    'https://usuario:clave@ejemplo.invalid',
    'https://ejemplo.invalid/ruta',
    'https://ejemplo.invalid?clave=valor',
    'https://ejemplo.invalid#ruta',
    '//ejemplo.invalid',
  ])
    expect(() => origenNativo({ apiOrigin })).toThrow('servidor HTTPS');
  expect(() => origenNativo(null)).toThrow('servidor HTTPS');
});
