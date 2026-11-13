import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { Body, Controller, Get, HttpException, Post } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { clienteCrearSchema, problemDetailsSchema } from 'shared';
import request from 'supertest';
import { z } from 'zod';
import { AppModule } from '../app.module.js';
import { crearApi } from '../bootstrap.js';
import { validarEntorno } from '../config/entorno.js';
import { configurarHttp } from './configurar-http.js';
import { ProblemException } from './problem-details.filter.js';
import { Publico } from '../auth/jwt-auth.guard.js';

const secreto = 'secreto-sintetico-no-publicable';
const cliente = { tipo: 'persona', nombre: 'Cliente de prueba', ciclo: 'prospecto' };

class ClienteEntrada extends createZodDto(clienteCrearSchema) {}
class RespuestaPrueba extends createZodDto(z.object({ estado: z.literal('ok') })) {}

// Estas rutas solo existen dentro del módulo de prueba, sin persistencia ni datos reales.
@Controller('pruebas')
@Publico()
class PruebasController {
  @Post('validar')
  validar(@Body() datos: ClienteEntrada) {
    return { nombre: datos.nombre };
  }

  @Get('serializar')
  @ZodResponse({ type: RespuestaPrueba })
  serializar() {
    return { estado: 'ok' as const, token: secreto };
  }

  @Get('serializacion-invalida')
  @ZodResponse({ type: RespuestaPrueba })
  serializacionInvalida() {
    // Respuesta deliberadamente inválida para comprobar la barrera de salida.
    return { estado: secreto } as unknown as RespuestaPrueba;
  }

  @Get('error')
  error() {
    throw new Error(secreto);
  }

  @Get('prohibido')
  prohibido() {
    throw new HttpException({ message: secreto, detail: secreto }, 403);
  }

  @Get('limite')
  limite() {
    throw new ProblemException(403, 'LIMITE_DEL_PLAN', 'Se alcanzó el máximo de clientes.', {
      limite: 'clientes',
      usado: 30,
      maximo: 30,
    });
  }
}

@Controller('privada-sin-anotacion')
class PrivadaController {
  @Get()
  obtener() {
    return { estado: 'ok' };
  }
}

async function prepararApi(modo: 'test' | 'development' | 'production') {
  const modulo = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [PruebasController, PrivadaController],
  })
    .overrideProvider(ConfigService)
    .useValue(
      new ConfigService(
        validarEntorno({
          NODE_ENV: modo,
          LOG_LEVEL: 'silent',
          // El correo real es obligatorio en producción: registro e invitaciones lo usan.
          ...(modo === 'production'
            ? {
                SMTP_URL: 'smtp://usuario:secreto@smtp.example.invalid:587',
                MAIL_FROM: 'noreply@example.invalid',
              }
            : {}),
        }),
      ),
    )
    .compile();
  const app = modulo.createNestApplication<NestExpressApplication>({
    logger: false,
    bodyParser: false,
  });
  configurarHttp(app);
  await app.init();
  return app;
}

describe('protecciones HTTP en el arranque real', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await crearApi();
    await app.init();
  });
  afterAll(async () => {
    await app?.close();
  });

  it('envía cabeceras de seguridad y genera un identificador propio', async () => {
    const respuesta = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('X-Request-Id', secreto)
      .expect(200);
    expect(respuesta.headers['x-content-type-options']).toBe('nosniff');
    expect(respuesta.headers['referrer-policy']).toBe('no-referrer');
    expect(respuesta.headers['x-powered-by']).toBeUndefined();
    expect(respuesta.headers['strict-transport-security']).toBeUndefined();
    expect(respuesta.headers['content-security-policy']).toContain("script-src 'self'");
    expect(respuesta.headers['content-security-policy']).not.toMatch(/unsafe-inline|unsafe-eval/);
    expect(respuesta.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    const segunda = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(segunda.headers['x-request-id']).not.toBe(respuesta.headers['x-request-id']);
  });

  it.each(['https://localhost', 'capacitor://localhost'])(
    'admite el origen nativo %s',
    async (origen) => {
      const respuesta = await request(app.getHttpServer())
        .get('/api/v1/health')
        .set('Origin', origen)
        .expect(200);
      expect(respuesta.headers['access-control-allow-origin']).toBe(origen);
      expect(respuesta.headers['access-control-allow-credentials']).toBe('true');
      expect(respuesta.headers['access-control-expose-headers']).toContain('Retry-After');
      expect(respuesta.headers['vary']).toContain('Origin');
    },
  );

  it('admite el origen del frente desplegado (APP_ORIGIN por omisión)', async () => {
    const respuesta = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:8100')
      .expect(200);
    expect(respuesta.headers['access-control-allow-origin']).toBe('http://localhost:8100');
    expect(respuesta.headers['access-control-allow-credentials']).toBe('true');
  });

  it.each(['https://ajeno.invalid', 'https://localhost.ajeno.invalid', 'null'])(
    'no habilita CORS para %s',
    async (origen) => {
      const respuesta = await request(app.getHttpServer())
        .get('/api/v1/health')
        .set('Origin', origen)
        .expect(200);
      expect(respuesta.headers['access-control-allow-origin']).toBeUndefined();
    },
  );

  it('responde al preflight con los métodos y cabeceras de la API', async () => {
    const respuesta = await request(app.getHttpServer())
      .options('/api/v1/health')
      .set('Origin', 'https://localhost')
      .set('Access-Control-Request-Method', 'PUT')
      .set('Access-Control-Request-Headers', 'authorization,x-app-version,idempotency-key')
      .expect(204);
    expect(respuesta.headers['access-control-allow-methods']).toContain('PUT');
    expect(respuesta.headers['access-control-allow-headers']).toContain('Idempotency-Key');
    expect(respuesta.headers['content-security-policy']).toBeDefined();
  });

  it('normaliza el 404 sin reflejar rutas ni parámetros del usuario', async () => {
    const respuesta = await request(app.getHttpServer())
      .get(`/api/v1/${secreto}?token=${secreto}`)
      .expect(404);
    expect(respuesta.headers['content-type']).toContain('application/problem+json');
    expect(respuesta.body).toMatchObject({ status: 404, code: 'NO_ENCONTRADO' });
    expect(problemDetailsSchema.safeParse(respuesta.body).success).toBe(true);
    expect(respuesta.text).not.toContain(secreto);
  });

  it.each(['/api/docs', '/api/docs-json', '/api/docs-yaml', '/api/docs/swagger-ui-init.js'])(
    'oculta la documentación en pruebas: %s',
    async (ruta) => {
      await request(app.getHttpServer()).get(ruta).expect(404);
    },
  );
});

describe('validación, serialización y errores HTTP', () => {
  let app: NestExpressApplication;
  beforeAll(async () => {
    app = await prepararApi('test');
  });
  afterAll(async () => {
    await app?.close();
  });

  it('una ruta sin anotación queda protegida por omisión', async () => {
    const respuesta = await request(app.getHttpServer())
      .get('/api/v1/privada-sin-anotacion')
      .expect(401);
    expect(respuesta.body.code).toBe('NO_AUTENTICADO');
  });

  it('una ruta pública no intenta autenticar un bearer inválido', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/pruebas/serializar')
      .set('Authorization', 'Bearer invalido')
      .expect(200);
  });

  it('valida entradas con el esquema compartido y entrega los datos normalizados', async () => {
    const respuesta = await request(app.getHttpServer())
      .post('/api/v1/pruebas/validar')
      .send({ ...cliente, nombre: '  Cliente de prueba  ' })
      .expect(201);
    expect(respuesta.body).toEqual({ nombre: 'Cliente de prueba' });
  });

  it.each([{ ...cliente, empresa_id: secreto }, { ...cliente, nombre: '' }, { correo: secreto }])(
    'rechaza entradas inválidas sin exponerlas: %p',
    async (datos) => {
      const respuesta = await request(app.getHttpServer())
        .post('/api/v1/pruebas/validar')
        .send(datos)
        .expect(400);
      expect(respuesta.body).toMatchObject({ status: 400, code: 'VALIDACION' });
      expect(respuesta.text).not.toContain(secreto);
      expect(respuesta.headers['content-type']).toContain('application/problem+json');
    },
  );

  it('descarta campos ajenos al esquema de salida', async () => {
    const respuesta = await request(app.getHttpServer())
      .get('/api/v1/pruebas/serializar')
      .expect(200);
    expect(respuesta.body).toEqual({ estado: 'ok' });
  });

  it.each([
    ['error', 500, 'ERROR_INTERNO'],
    ['serializacion-invalida', 500, 'ERROR_INTERNO'],
    ['prohibido', 403, 'SIN_PERMISO'],
    ['limite', 403, 'LIMITE_DEL_PLAN'],
  ])('normaliza el error de %s', async (ruta, status, codigo) => {
    const respuesta = await request(app.getHttpServer())
      .get(`/api/v1/pruebas/${ruta}`)
      .expect(status);
    expect(respuesta.body).toMatchObject({ status, code: codigo });
    expect(problemDetailsSchema.safeParse(respuesta.body).success).toBe(true);
    expect(respuesta.text).not.toContain(secreto);
    if (codigo === 'LIMITE_DEL_PLAN') {
      expect(respuesta.body).toMatchObject({ limite: 'clientes', usado: 30, maximo: 30 });
    }
  });

  it.each([`{"password":"${secreto}"`, `"${secreto}"`])(
    'rechaza JSON malformado o primitivo sin reflejar el cuerpo',
    async (cuerpo) => {
      const respuesta = await request(app.getHttpServer())
        .post('/api/v1/pruebas/validar')
        .set('Origin', 'https://localhost')
        .set('Content-Type', 'application/json')
        .send(cuerpo)
        .expect(400);
      expect(respuesta.body).toMatchObject({ status: 400, code: 'VALIDACION' });
      expect(respuesta.text).not.toContain(secreto);
      expect(respuesta.headers['access-control-allow-origin']).toBe('https://localhost');
      expect(respuesta.headers['x-content-type-options']).toBe('nosniff');
    },
  );

  it('rechaza cuerpos mayores a 256 KiB con Problem Details', async () => {
    const respuesta = await request(app.getHttpServer())
      .post('/api/v1/pruebas/validar')
      .send({ nombre: secreto.repeat(10_000) })
      .expect(413);
    expect(respuesta.body).toMatchObject({ status: 413, code: 'VALIDACION' });
    expect(respuesta.headers['content-type']).toContain('application/problem+json');
    expect(respuesta.text).not.toContain(secreto);
  });

  it('limita por IP y ruta sin confiar en X-Forwarded-For y devuelve Retry-After', async () => {
    for (let indice = 0; indice < 120; indice += 1) {
      await request(app.getHttpServer())
        .get('/api/v1/health')
        .set('X-Forwarded-For', `192.0.2.${(indice % 250) + 1}`)
        .expect(200);
    }
    const respuesta = await request(app.getHttpServer()).get('/api/v1/health').expect(429);
    expect(respuesta.body).toMatchObject({ status: 429, code: 'LIMITE_DE_PETICIONES' });
    expect(respuesta.headers['content-type']).toContain('application/problem+json');
    expect(Number(respuesta.headers['retry-after'])).toBeGreaterThan(0);
  });
});

describe.each(['development', 'production'] as const)('configuración de %s', (modo) => {
  let app: NestExpressApplication;
  beforeAll(async () => {
    app = await prepararApi(modo);
  });
  afterAll(async () => {
    await app?.close();
  });

  it('aplica HSTS únicamente en producción y conserva scripts propios', async () => {
    const respuesta = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(respuesta.headers['content-security-policy']).toContain("script-src 'self'");
    if (modo === 'production') {
      expect(respuesta.headers['strict-transport-security']).toBe(
        'max-age=31536000; includeSubDomains',
      );
      expect(respuesta.headers['content-security-policy']).not.toContain('unsafe-inline');
    } else expect(respuesta.headers['strict-transport-security']).toBeUndefined();
  });

  it('publica Swagger y sus recursos únicamente en desarrollo', async () => {
    for (const ruta of [
      '/api/docs',
      '/api/docs-json',
      '/api/docs-yaml',
      '/api/docs/swagger-ui-init.js',
    ]) {
      const respuesta = await request(app.getHttpServer())
        .get(ruta)
        .expect(modo === 'development' ? 200 : 404);
      if (modo === 'development' && ruta === '/api/docs-json') {
        expect(respuesta.body).toMatchObject({
          info: { title: 'API de Núcleo' },
          paths: { '/api/v1/health': { get: { responses: { '200': expect.any(Object) } } } },
        });
      }
      if (modo === 'development' && ruta === '/api/docs') {
        expect(respuesta.headers['content-security-policy']).toContain(
          "style-src 'self' 'unsafe-inline'",
        );
        expect(respuesta.text).toContain('<title>API de Núcleo</title>');
        expect(respuesta.text).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/);
      }
    }
  });
});
