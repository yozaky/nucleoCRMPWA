import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { createServer } from 'node:http';
import pino from 'pino';
import pinoHttp from 'pino-http';
import request from 'supertest';
import { opcionesLogger } from './logger.js';

describe('privacidad de los registros', () => {
  it.each(['directo', 'estructurado'])(
    'impide que Pino copie el mensaje de un error %s al campo msg',
    (formato) => {
      let salida = '';
      const logger = pino(opcionesLogger('info'), {
        write: (linea) => {
          salida += linea;
        },
      });
      const error = new Error('secreto-sintetico-en-el-error');
      if (formato === 'directo') logger.error(error);
      else logger.error({ err: error, context: 'Prueba' });
      expect(salida).not.toMatch(/secreto-sintetico|stack/);
      const registro: unknown = JSON.parse(salida);
      expect(registro).toMatchObject({
        msg: 'Falló una operación.',
        err: { tipo: 'Error' },
      });
    },
  );

  it('omite datos de petición, credenciales y errores originales', () => {
    let salida = '';
    const logger = pino(opcionesLogger('info'), {
      write: (linea) => {
        salida += linea;
      },
    });
    logger.info(
      {
        req: {
          id: 'peticion-sintetica',
          method: 'POST',
          url: '/?q=secreto-sintetico',
          remoteAddress: '192.0.2.44',
          headers: { authorization: 'Bearer secreto-sintetico' },
          body: { correo: 'persona@ejemplo.invalid' },
        },
        res: { statusCode: 400, headers: { 'set-cookie': 'secreto-sintetico' } },
        err: new Error('secreto-sintetico'),
        password: 'secreto-sintetico',
        token: 'secreto-sintetico',
        refresh_token: 'secreto-sintetico',
        correo: 'persona@ejemplo.invalid',
        telefono: '+525512345678',
      },
      'Petición de prueba.',
    );
    expect(salida).not.toMatch(
      /secreto-sintetico|persona@|525512345678|192\.0\.2\.44|stack|authorization/,
    );
    const registro: unknown = JSON.parse(salida);
    expect(registro).toMatchObject({
      req: { id: 'peticion-sintetica', metodo: 'POST' },
      res: { estado: 400 },
      err: { tipo: 'Error' },
    });
  });
});

describe('registros de peticiones HTTP reales', () => {
  let salida = '';
  const secreto = 'secreto-http-sintetico';
  const middleware = pinoHttp(opcionesLogger('info'), {
    write: (linea) => {
      salida += linea;
    },
  });
  const servidor = createServer((peticion, respuesta) => {
    middleware(peticion, respuesta, () => {
      peticion.resume();
      respuesta.statusCode = peticion.url?.startsWith('/fallar') ? 500 : 200;
      respuesta.setHeader('Set-Cookie', `refresh=${secreto}; HttpOnly`);
      respuesta.end('Respuesta de prueba.');
    });
  });
  beforeAll(async () => {
    await new Promise<void>((resolver) => {
      servidor.listen(0, '127.0.0.1', resolver);
    });
  });
  afterAll(async () => {
    await new Promise<void>((resolver, rechazar) => {
      servidor.close((error) => (error ? rechazar(error) : resolver()));
    });
  });

  it.each([
    ['/peticion', 200, 30, 'Petición atendida.'],
    ['/fallar', 500, 50, 'La petición falló.'],
  ])('omite datos personales y secretos en %s', async (ruta, estado, nivel, mensaje) => {
    salida = '';
    const respuesta = await request(servidor)
      .post(`${ruta}?correo=${secreto}`)
      .set('Authorization', `Bearer ${secreto}`)
      .set('Cookie', `refresh=${secreto}`)
      .set('Stripe-Signature', 't=1234567890,v1=firma-stripe-sintetica')
      .set('X-Request-Id', secreto)
      .send({ password: secreto, correo: 'persona@ejemplo.invalid' })
      .expect(estado);
    expect(salida).not.toMatch(
      /secreto-http|persona@|127\.0\.0\.1|authorization|cookie|stack|headers|url|stripe-signature|firma-stripe/i,
    );
    const registro: unknown = JSON.parse(salida.trim());
    expect(registro).toMatchObject({
      level: nivel,
      msg: mensaje,
      req: { id: respuesta.headers['x-request-id'], metodo: 'POST' },
      res: { estado },
    });
  });
});
