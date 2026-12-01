import { describe, expect, it } from '@jest/globals';
import { entornoSchema, validarEntorno } from './entorno.js';
import { createECDH } from 'node:crypto';

describe('configuración de entorno del servidor', () => {
  it('valida pares VAPID sin revelar valores y admite credenciales ausentes', () => {
    const clave = createECDH('prime256v1');
    clave.generateKeys();
    const datos = {
      VAPID_PUBLIC_KEY: clave.getPublicKey('base64url'),
      VAPID_PRIVATE_KEY: clave.getPrivateKey('base64url'),
      VAPID_SUBJECT: 'mailto:prueba@ejemplo.invalid',
    };
    expect(validarEntorno(datos).VAPID_PUBLIC_KEY).toBe(datos.VAPID_PUBLIC_KEY);
    expect(() => validarEntorno({ ...datos, VAPID_PRIVATE_KEY: 'a'.repeat(43) })).toThrow(
      'Configuración de entorno inválida en: VAPID_PUBLIC_KEY.',
    );
    expect(
      validarEntorno({ VAPID_PUBLIC_KEY: '', FCM_PRIVATE_KEY: '' }).VAPID_PUBLIC_KEY,
    ).toBeUndefined();
  });
  it('aplica valores locales por omisión sin exigir credenciales futuras', () => {
    expect(validarEntorno({})).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      HOST: '127.0.0.1',
      APP_ORIGIN: 'http://localhost:8100',
      DOCUMENTOS_BORRADOR: false,
      MIN_APP_VERSION: '0.0.0',
      OPERADORES_PLANES_IDS: [],
      STORAGE_DIR: './tmp/archivos',
      LOG_LEVEL: 'info',
    });
  });

  it('permite pausar altas con un valor explícito de entorno', () => {
    expect(validarEntorno({ STRIPE_NUEVAS_ALTAS: 'false' }).STRIPE_NUEVAS_ALTAS).toBe(false);
    expect(validarEntorno({ STRIPE_NUEVAS_ALTAS: 'true' }).STRIPE_NUEVAS_ALTAS).toBe(true);
    expect(() => validarEntorno({ STRIPE_NUEVAS_ALTAS: '0' })).toThrow('STRIPE_NUEVAS_ALTAS');
  });

  it('valida los días de gracia de Stripe entre cero y treinta', () => {
    expect(validarEntorno({ STRIPE_GRACIA_DIAS: '0' }).STRIPE_GRACIA_DIAS).toBe(0);
    expect(validarEntorno({ STRIPE_GRACIA_DIAS: '7' }).STRIPE_GRACIA_DIAS).toBe(7);
    expect(() => validarEntorno({ STRIPE_GRACIA_DIAS: '31' })).toThrow('STRIPE_GRACIA_DIAS');
  });

  it('exige la configuración de prueba completa para habilitar el portal', () => {
    const id = 'bpc_SinteticoPrueba';
    const configuracion = {
      STRIPE_PORTAL_CONFIG_ID: id,
      STRIPE_API_KEY: 'sk_test_SinteticaPrueba',
      STRIPE_WEBHOOK_SECRET: 'whsec_SinteticoPrueba',
      STRIPE_INICIO_PRECIO_ID: 'price_SinteticoPrueba',
      STRIPE_INICIO_MONTO_CENTAVOS: '23084',
    };
    expect(validarEntorno(configuracion).STRIPE_PORTAL_CONFIG_ID).toBe(id);
    expect(entornoSchema.safeParse({ STRIPE_PORTAL_CONFIG_ID: id }).success).toBe(false);
    expect(entornoSchema.safeParse({ ...configuracion, NODE_ENV: 'production' }).success).toBe(
      false,
    );
  });

  it('acepta solo UUID de usuarios en la lista de operadores de planes', () => {
    const primerId = '0199ab00-0000-7000-8000-000000000001';
    const segundoId = '0199ab00-0000-7000-8000-000000000002';
    expect(
      validarEntorno({ OPERADORES_PLANES_IDS: ` ${primerId.toUpperCase()}, ${segundoId} ` })
        .OPERADORES_PLANES_IDS,
    ).toEqual([primerId, segundoId]);
    expect(validarEntorno({ OPERADORES_PLANES_IDS: ' ' }).OPERADORES_PLANES_IDS).toEqual([]);
    for (const valor of ['operador@ejemplo.invalid', `${primerId},`]) {
      expect(() => validarEntorno({ OPERADORES_PLANES_IDS: valor })).toThrow(
        'Configuración de entorno inválida en: OPERADORES_PLANES_IDS.',
      );
    }
  });

  const entornoProduccion = {
    NODE_ENV: 'production',
    SMTP_URL: 'smtp://usuario:secreto%40proveedor@smtp.example.invalid:587',
    MAIL_FROM: 'noreply@example.invalid',
  } as const;

  it('acepta una clave restringida real con webhook y HTTPS en producción', () => {
    const real = {
      ...entornoProduccion,
      APP_ORIGIN: 'https://nucleo.example.invalid',
      STRIPE_API_KEY: 'rk_live_SinteticaNucleo',
      STRIPE_WEBHOOK_SECRET: 'whsec_SinteticoNucleo',
    };
    expect(validarEntorno(real).STRIPE_API_KEY).toBe(real.STRIPE_API_KEY);
    expect(() => validarEntorno({ ...real, NODE_ENV: 'test' })).toThrow('STRIPE_API_KEY');
    expect(() => validarEntorno({ ...real, STRIPE_API_KEY: 'sk_test_SinteticaNucleo' })).toThrow(
      'STRIPE_API_KEY',
    );
    expect(() => validarEntorno({ ...real, APP_ORIGIN: 'http://nucleo.example.invalid' })).toThrow(
      'APP_ORIGIN',
    );
    expect(() =>
      validarEntorno({ ...real, STRIPE_INICIO_PRECIO_ID: 'price_SinteticoNucleo' }),
    ).toThrow('STRIPE_INICIO_PRECIO_ID');
    expect(() => validarEntorno({ ...real, STRIPE_WEBHOOK_SECRET: '' })).toThrow(
      'STRIPE_WEBHOOK_SECRET',
    );
  });

  it('permite alojar la demostración con un sandbox explícito y HTTPS', () => {
    const demo = {
      ...entornoProduccion,
      APP_ORIGIN: 'https://nucleo.example.invalid',
      STRIPE_MODO: 'prueba',
      STRIPE_API_KEY: 'rk_test_DemoSintetica',
      STRIPE_WEBHOOK_SECRET: 'whsec_DemoSintetico',
    };
    expect(validarEntorno(demo).STRIPE_MODO).toBe('prueba');
    expect(() => validarEntorno({ ...demo, STRIPE_API_KEY: 'rk_live_DemoSintetica' })).toThrow(
      'STRIPE_API_KEY',
    );
    expect(() => validarEntorno({ ...demo, APP_ORIGIN: 'http://nucleo.example.invalid' })).toThrow(
      'APP_ORIGIN',
    );
    expect(() => validarEntorno({ STRIPE_MODO: 'produccion' })).toThrow('STRIPE_MODO');
  });

  it('selecciona escucha local en pruebas y en todas las interfaces en producción', () => {
    expect(validarEntorno({ NODE_ENV: 'test' }).HOST).toBe('127.0.0.1');
    expect(validarEntorno({ ...entornoProduccion }).HOST).toBe('0.0.0.0');
    expect(validarEntorno({ ...entornoProduccion, HOST: '127.0.0.1' }).HOST).toBe('127.0.0.1');
  });

  it('exige SMTP_URL y MAIL_FROM juntas y con formato de envío', () => {
    const smtp = { SMTP_URL: entornoProduccion.SMTP_URL, MAIL_FROM: entornoProduccion.MAIL_FROM };
    expect(validarEntorno({ ...smtp }).SMTP_URL).toBe(smtp.SMTP_URL);
    expect(() => validarEntorno({ SMTP_URL: smtp.SMTP_URL })).toThrow(
      'Configuración de entorno inválida en: MAIL_FROM.',
    );
    expect(() => validarEntorno({ MAIL_FROM: smtp.MAIL_FROM })).toThrow(
      'Configuración de entorno inválida en: SMTP_URL.',
    );
    expect(() => validarEntorno({ ...smtp, SMTP_URL: 'http://smtp.example.invalid' })).toThrow(
      'Configuración de entorno inválida en: SMTP_URL.',
    );
  });

  it('no arranca en producción sin correo real', () => {
    expect(() => validarEntorno({ NODE_ENV: 'production' })).toThrow(
      'Configuración de entorno inválida en: SMTP_URL.',
    );
  });

  it.each([
    ['1', 1],
    ['3000', 3000],
    ['00080', 80],
    ['65535', 65_535],
  ])('valida el puerto decimal %s y entrega %s como entero', (texto, esperado) => {
    expect(validarEntorno({ PORT: texto }).PORT).toBe(esperado);
  });

  it.each([
    '',
    '0',
    '65536',
    '100000',
    '-1',
    '+3000',
    ' 3000',
    '3000 ',
    '3e3',
    '3000.0',
    '0xBB8',
    '3000\n',
    3000,
    null,
    true,
  ])('rechaza puerto inválido sin coerción permisiva: %s', (puerto) => {
    expect(() => validarEntorno({ PORT: puerto })).toThrow(
      'Configuración de entorno inválida en: PORT.',
    );
  });

  it.each(['127.0.0.1', '0.0.0.0', '192.0.2.10', '::1', '::', '2001:db8::1'])(
    'admite una dirección IP de escucha: %s',
    (host) => expect(validarEntorno({ HOST: host }).HOST).toBe(host),
  );

  it.each([
    'localhost',
    '256.0.0.1',
    '192.0.2',
    '[::1]',
    'http://127.0.0.1',
    '127.0.0.1:3000',
    '',
    ' ::1 ',
    null,
    123,
  ])('rechaza host inválido: %s', (host) =>
    expect(() => validarEntorno({ HOST: host })).toThrow('HOST'),
  );

  it.each([
    ['http://localhost:8100', 'http://localhost:8100'],
    ['https://negocio.example.invalid/', 'https://negocio.example.invalid'],
    ['https://NEGOCIO.example.invalid:443', 'https://negocio.example.invalid'],
    ['http://[::1]:8100/', 'http://[::1]:8100'],
  ])('normaliza solamente el origen %s', (valor, esperado) => {
    expect(validarEntorno({ APP_ORIGIN: valor }).APP_ORIGIN).toBe(esperado);
  });

  it.each([
    'https://negocio.example.invalid/app',
    'https://negocio.example.invalid/.',
    'https://negocio.example.invalid/..',
    'https://negocio.example.invalid/?q=1',
    'https://negocio.example.invalid?',
    'https://negocio.example.invalid/#inicio',
    'https://negocio.example.invalid#',
    'https://usuario:clave-falsa@negocio.example.invalid',
    'https://@negocio.example.invalid',
    'https://negocio.example.invalid\\',
    ' https://negocio.example.invalid',
    'https://negocio.example.invalid\n',
    'ftp://negocio.example.invalid',
    'capacitor://localhost',
    'javascript:alert(1)',
    '//negocio.example.invalid',
    'https://',
    '',
  ])('rechaza URL que no es un origen HTTP válido: %s', (origen) => {
    expect(() => validarEntorno({ APP_ORIGIN: origen })).toThrow('APP_ORIGIN');
  });

  it.each(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])(
    'admite el nivel de registro %s',
    (nivel) => expect(validarEntorno({ LOG_LEVEL: nivel }).LOG_LEVEL).toBe(nivel),
  );

  it('rechaza perfiles y niveles ajenos a la configuración prevista', () => {
    expect(() => validarEntorno({ NODE_ENV: 'staging' })).toThrow('NODE_ENV');
    expect(() => validarEntorno({ NODE_ENV: '' })).toThrow('NODE_ENV');
    expect(() => validarEntorno({ LOG_LEVEL: 'verbose' })).toThrow('LOG_LEVEL');
    expect(() => validarEntorno({ LOG_LEVEL: 'INFO' })).toThrow('LOG_LEVEL');
  });

  it('descarta variables ajenas sin exponerlas ni modificar la entrada', () => {
    const entrada = Object.freeze({
      PORT: '3200',
      DATABASE_ADMIN_URL: 'postgres://usuario:secreto-sintetico@servidor/base',
      COOKIE_SECRET: 'secreto-sintetico-no-real',
      OTRA_VARIABLE: 'valor-sintetico',
    });
    const resultado = validarEntorno(entrada);
    expect(resultado.PORT).toBe(3200);
    expect(Object.keys(resultado).sort()).toEqual([
      'APP_ORIGIN',
      'DOCUMENTOS_BORRADOR',
      'HOST',
      'LOG_LEVEL',
      'MIN_APP_VERSION',
      'NODE_ENV',
      'OPERADORES_PLANES_IDS',
      'PORT',
      'STORAGE_DIR',
    ]);
    expect(JSON.stringify(resultado)).not.toContain('secreto-sintetico');
    expect(entrada.PORT).toBe('3200');
  });

  it('informa todas las claves inválidas sin valores, secretos ni error crudo de Zod', () => {
    const secreto = 'secreto-sintetico-que-no-debe-aparecer';
    try {
      validarEntorno({
        NODE_ENV: secreto,
        PORT: secreto,
        HOST: secreto,
        APP_ORIGIN: `https://usuario:${secreto}@negocio.example.invalid`,
        LOG_LEVEL: secreto,
        DATABASE_ADMIN_URL: `postgres://postgres:${secreto}@localhost/postgres`,
      });
      throw new Error('La configuración inválida no fue rechazada.');
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(Error);
      if (!(error instanceof Error)) throw error;
      expect(error.name).toBe('Error');
      expect(error.message).toBe(
        'Configuración de entorno inválida en: NODE_ENV, PORT, HOST, APP_ORIGIN, LOG_LEVEL.',
      );
      expect(error.stack).not.toContain(secreto);
      expect(error.cause).toBeUndefined();
      expect(error).not.toHaveProperty('issues');
    }
  });

  it('expone el esquema reutilizable y rechaza datos inválidos mediante safeParse', () => {
    expect(entornoSchema.safeParse({ NODE_ENV: 'test', PORT: '3001' }).success).toBe(true);
    expect(entornoSchema.safeParse({ PORT: 'invalido' }).success).toBe(false);
  });

  it('admite una llave de 256 bits y trata la variable vacía como ausente', () => {
    expect(validarEntorno({ JWT_ACCESS_SECRET: 'ab'.repeat(32) }).JWT_ACCESS_SECRET).toBe(
      'ab'.repeat(32),
    );
    expect(validarEntorno({ JWT_ACCESS_SECRET: '' }).JWT_ACCESS_SECRET).toBeUndefined();
    for (const valor of ['corta', 'ab'.repeat(31), 'gh'.repeat(32), 'AB'.repeat(32)]) {
      expect(() => validarEntorno({ JWT_ACCESS_SECRET: valor })).toThrow(
        'Configuración de entorno inválida en: JWT_ACCESS_SECRET.',
      );
    }
  });

  it('conserva el directorio privado configurado y rechaza rutas vacías o controles', () => {
    expect(validarEntorno({ STORAGE_DIR: '/datos/archivos' }).STORAGE_DIR).toBe('/datos/archivos');
    for (const valor of [
      '',
      ' tmp/archivos',
      'tmp/archivos ',
      'tmp/\u0000archivo',
      'a'.repeat(1025),
    ]) {
      expect(() => validarEntorno({ STORAGE_DIR: valor })).toThrow(
        'Configuración de entorno inválida en: STORAGE_DIR.',
      );
    }
  });

  it('acepta credenciales de Google opcionales y las omite si están vacías', () => {
    const con = validarEntorno({
      GOOGLE_CLIENT_ID: '123456789-abc.apps.googleusercontent.com',
      GOOGLE_CLIENT_SECRET: 'GOCSPX-secreto123',
    });
    expect(con.GOOGLE_CLIENT_ID).toBe('123456789-abc.apps.googleusercontent.com');
    expect(con.GOOGLE_CLIENT_SECRET).toBe('GOCSPX-secreto123');
    expect(validarEntorno({}).GOOGLE_CLIENT_ID).toBeUndefined();
    expect(validarEntorno({ GOOGLE_CLIENT_ID: '' }).GOOGLE_CLIENT_ID).toBeUndefined();
    expect(validarEntorno({ GOOGLE_CLIENT_SECRET: '' }).GOOGLE_CLIENT_SECRET).toBeUndefined();
    expect(() => validarEntorno({ GOOGLE_CLIENT_ID: 'corto' })).toThrow(
      'Configuración de entorno inválida en: GOOGLE_CLIENT_ID.',
    );
  });
});
