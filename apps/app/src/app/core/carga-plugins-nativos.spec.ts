import { TestBed } from '@angular/core/testing';
import { afterEach, expect, it } from 'vitest';
import { ES_NATIVO } from './refresh-store.js';
import { CARGAR_RED_NATIVA } from './red.service.js';
import { CARGAR_APP_NATIVA } from './actividad-nativa.service.js';
import { CARGAR_PREFERENCIAS_NATIVAS } from './preferencias-nativas.service.js';
import { CARGAR_GOOGLE_AUTH_NATIVO } from './google-auth-nativo.service.js';

afterEach(() => TestBed.resetTestingModule());

it('las fábricas reales devuelven puertos planos sin resolver el proxy thenable de Capacitor', async () => {
  TestBed.configureTestingModule({ providers: [{ provide: ES_NATIVO, useValue: true }] });
  const cargarRed = TestBed.inject(CARGAR_RED_NATIVA)!;
  const cargarApp = TestBed.inject(CARGAR_APP_NATIVA)!;
  const cargarPreferencias = TestBed.inject(CARGAR_PREFERENCIAS_NATIVAS)!;
  const cargarGoogle = TestBed.inject(CARGAR_GOOGLE_AUTH_NATIVO)!;
  const puertos = await Promise.all([
    cargarRed(),
    cargarApp(),
    cargarPreferencias(),
    cargarGoogle(),
  ]);
  for (const puerto of puertos) expect('then' in puerto).toBe(false);
  expect(typeof puertos[0].getStatus).toBe('function');
  expect(typeof puertos[1].getState).toBe('function');
  expect(typeof puertos[2].set).toBe('function');
  expect(typeof puertos[3].iniciar).toBe('function');
});
