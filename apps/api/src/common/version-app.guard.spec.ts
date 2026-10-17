import { describe, expect, it } from '@jest/globals';
import { Controller, Get, type ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { PinoLogger } from 'nestjs-pino';
import request from 'supertest';
import { Publico } from '../auth/jwt-auth.guard.js';
import { validarEntorno } from '../config/entorno.js';
import { ProblemDetailsFilter, ProblemException } from './problem-details.filter.js';
import { VersionAppGuard } from './version-app.guard.js';

class Privada {}
class Publica {}
Publico()(Publica);

// Servidor exclusivo de esta prueba: comprueba versión/filtro HTTP sin autenticar ni abrir BD.
@Controller('version-prueba')
class VersionPruebaController {
  @Get()
  consultar() {
    return { estado: 'ok' };
  }
}
function preparar(cabecera: unknown, minima = '1.9.0', publica = false, tipo = 'http') {
  const guardia = new VersionAppGuard(
    new ConfigService(validarEntorno({ MIN_APP_VERSION: minima })),
    new Reflector(),
  );
  const contexto = {
    getType: () => tipo,
    getHandler: () => () => undefined,
    getClass: () => (publica ? Publica : Privada),
    switchToHttp: () => ({ getRequest: () => ({ headers: { 'x-app-version': cabecera } }) }),
  } as unknown as ExecutionContext;
  return () => guardia.canActivate(contexto);
}

describe('versión mínima del cliente', () => {
  it.each(['1.9.0', '1.10.0', '2.0.0'])('admite una versión vigente: %s', (version) => {
    expect(preparar(version)()).toBe(true);
  });
  it.each(['1.8.99', '0.9.0', '1.09.0', '1.9.0-beta', 'secreto-sintetico', ['1.9.0'], undefined])(
    'responde 426 antes de persistir con versión vieja, ausente o inválida: %s',
    (version) => {
      try {
        preparar(version)();
        throw new Error('La guardia no rechazó la versión.');
      } catch (error: unknown) {
        expect(error).toBeInstanceOf(ProblemException);
        if (!(error instanceof ProblemException)) throw error;
        expect(error.getStatus()).toBe(426);
        expect(error.getResponse()).toEqual({ code: 'ACTUALIZAR_APP' });
        expect(error.detalleConfiable).not.toContain('secreto');
      }
    },
  );
  it('interpreta un cliente sin cabecera como 0.0.0 mientras esa versión siga admitida', () => {
    expect(preparar(undefined, '0.0.0')()).toBe(true);
  });
  it('mantiene disponibles salud y acceso público y omite transportes ajenos a HTTP', () => {
    expect(preparar('invalida', '1.9.0', true)()).toBe(true);
    expect(preparar(undefined, '1.9.0', false, 'ws')()).toBe(true);
  });
  it('no arranca con una versión mínima inválida ni refleja su contenido en el error', () => {
    expect(() => validarEntorno({ MIN_APP_VERSION: 'secreto-sintetico' })).toThrow(
      'Configuración de entorno inválida en: MIN_APP_VERSION.',
    );
  });

  it('serializa el rechazo HTTP como Problem Details 426 sin reflejar la cabecera', async () => {
    const modulo = await Test.createTestingModule({
      controllers: [VersionPruebaController],
      providers: [
        {
          provide: ConfigService,
          useValue: new ConfigService(validarEntorno({ MIN_APP_VERSION: '1.10.0' })),
        },
        Reflector,
        { provide: PinoLogger, useValue: { error: () => {} } },
        { provide: APP_GUARD, useClass: VersionAppGuard },
        { provide: APP_FILTER, useClass: ProblemDetailsFilter },
      ],
    }).compile();
    const app = modulo.createNestApplication({ logger: false });
    try {
      await app.init();
      const respuesta = await request(app.getHttpServer())
        .get('/version-prueba')
        .set('X-App-Version', 'contenido-privado-sintetico')
        .expect(426);
      expect(respuesta.headers['content-type']).toContain('application/problem+json');
      expect(respuesta.body).toMatchObject({
        type: 'about:blank',
        status: 426,
        code: 'ACTUALIZAR_APP',
      });
      expect(JSON.stringify(respuesta.body)).not.toContain('contenido-privado');
      await request(app.getHttpServer())
        .get('/version-prueba')
        .set('X-App-Version', '1.10.0')
        .expect(200);
    } finally {
      await app.close();
    }
  });
});
