import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { CLAVE_PREFERENCIAS, PreferenciasService } from './preferencias.service.js';

afterEach(() => TestBed.resetTestingModule());

function preparar(guardada: string | null = null, tipo?: string) {
  const conexion = Object.assign(new EventTarget(), { type: tipo });
  const almacenamiento = {
    getItem: vi.fn(() => guardada),
    setItem: vi.fn(),
  };
  const ventana = Object.assign(new EventTarget(), {
    localStorage: almacenamiento,
    navigator: { connection: conexion },
  });
  const documento = { defaultView: ventana, documentElement: { dataset: {} } };
  TestBed.configureTestingModule({ providers: [{ provide: DOCUMENT, useValue: documento }] });
  const servicio = TestBed.inject(PreferenciasService);
  servicio.iniciar();
  return { servicio, documento, ventana, conexion, almacenamiento };
}

it.each([null, 'sin-json', '[]', '{"texto":"otro","ahorro_datos":"true"}'])(
  'usa valores seguros ante una preferencia ausente o inválida: %s',
  (guardada) => {
    const { servicio, documento } = preparar(guardada);
    expect(servicio.texto()).toBe('normal');
    expect(servicio.ahorroDatos()).toBe(false);
    expect(documento.documentElement.dataset).toEqual({ nuTexto: 'normal' });
  },
);

it('restaura y guarda ambas preferencias, ignorando valores de texto desconocidos', () => {
  const { servicio, almacenamiento, documento } = preparar(
    '{"texto":"grande","ahorro_datos":true}',
  );
  expect(documento.documentElement.dataset).toEqual({ nuTexto: 'grande' });
  expect(servicio.ahorroDatos()).toBe(true);
  servicio.cambiarTexto('normal');
  servicio.cambiarTexto('valor-invalido');
  expect(almacenamiento.setItem).toHaveBeenLastCalledWith(
    CLAVE_PREFERENCIAS,
    '{"texto":"normal","ahorro_datos":true}',
  );
  servicio.cambiarAhorro(false);
  expect(servicio.ahorroDatos()).toBe(false);
});

it('sincroniza otras pestañas y la limpieza del almacenamiento, y retira listeners', () => {
  const { servicio, ventana } = preparar();
  servicio.iniciar();
  ventana.dispatchEvent(new StorageEvent('storage', { key: 'otra', newValue: '{}' }));
  ventana.dispatchEvent(
    new StorageEvent('storage', {
      key: CLAVE_PREFERENCIAS,
      newValue: '{"texto":"grande","ahorro_datos":true}',
    }),
  );
  expect(servicio.texto()).toBe('grande');
  ventana.dispatchEvent(new StorageEvent('storage', { key: null }));
  expect(servicio.texto()).toBe('normal');
  TestBed.resetTestingModule();
  ventana.dispatchEvent(
    new StorageEvent('storage', { key: CLAVE_PREFERENCIAS, newValue: '{"texto":"grande"}' }),
  );
  expect(servicio.texto()).toBe('normal');
});

it('mantiene el cambio de esta página y avisa cuando no puede persistir', () => {
  const { servicio, almacenamiento, documento } = preparar();
  almacenamiento.setItem.mockImplementation(() => {
    throw new Error('Almacenamiento no disponible');
  });
  servicio.cambiarTexto('grande');
  expect(documento.documentElement.dataset).toEqual({ nuTexto: 'grande' });
  expect(servicio.aviso()).toContain('hasta cerrar esta página');
});

it('no impide iniciar cuando falla la lectura', () => {
  const { servicio, almacenamiento } = preparar();
  TestBed.resetTestingModule();
  almacenamiento.getItem.mockImplementation(() => {
    throw new Error('Sin acceso');
  });
  const documento = {
    defaultView: Object.assign(new EventTarget(), { localStorage: almacenamiento }),
    documentElement: { dataset: {} },
  };
  TestBed.configureTestingModule({ providers: [{ provide: DOCUMENT, useValue: documento }] });
  expect(() => TestBed.inject(PreferenciasService).iniciar()).not.toThrow();
  expect(servicio.texto()).toBe('normal');
});

it.each(['wifi', 'ethernet', 'cellular', 'unknown', undefined])(
  'con ahorro limita las descargas automáticas según la conexión: %s',
  (tipo) => {
    const { servicio, conexion } = preparar(null, tipo);
    expect(servicio.permiteDescargaAutomatica()).toBe(true);
    servicio.cambiarAhorro(true);
    expect(servicio.permiteDescargaAutomatica()).toBe(tipo === 'wifi' || tipo === 'ethernet');
    conexion.type = 'wifi';
    conexion.dispatchEvent(new Event('change'));
    expect(servicio.permiteDescargaAutomatica()).toBe(true);
  },
);
