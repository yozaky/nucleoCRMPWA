import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import type { INestApplication, INestApplicationContext } from '@nestjs/common';
import request from 'supertest';
import { version } from '../../package.json';
import { crearApi } from '../bootstrap.js';
import { Test } from '@nestjs/testing';
import { WorkerModule } from '../app.module.js';
import { ColaJobsService } from '../jobs/cola-jobs.service.js';
import { DespacharVencimientosService } from '../cotizaciones/despachar-vencimientos.service.js';
import { DespacharSaldosService } from '../cobranza/despachar-saldos.service.js';

describe('arranque de la API y worker', () => {
  let app: INestApplication;
  let worker: INestApplicationContext;

  beforeAll(async () => {
    app = await crearApi();
    await app.init();
    // El consumo real con PostgreSQL se verifica en importaciones-carga.integration.mjs.
    const contexto = await Test.createTestingModule({ imports: [WorkerModule] })
      .overrideProvider(ColaJobsService)
      .useValue({ obtener: async () => ({ work: async () => 'worker-sintetico' }) })
      .overrideProvider(DespacharVencimientosService)
      .useValue({ despachar: async () => 0 })
      .overrideProvider(DespacharSaldosService)
      .useValue({ despachar: async () => 0 })
      .compile();
    worker = await contexto.init();
  });

  afterAll(async () => {
    await app?.close();
    await worker?.close();
  });

  it('responde 200 en el endpoint health con el prefijo de versión', async () => {
    const respuesta = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(respuesta.body).toMatchObject({ estado: 'ok', servicio: 'nucleo-api', version });
    expect(respuesta.body.revision).toBeTruthy();
    expect(respuesta.headers['cache-control']).toBe('no-store');
  });

  it('no publica health fuera del prefijo de versión', async () => {
    await request(app.getHttpServer()).get('/health').expect(404);
  });

  it('crea un contexto de worker sin escuchar un puerto HTTP', () => {
    expect('getHttpServer' in worker).toBe(false);
  });
});
