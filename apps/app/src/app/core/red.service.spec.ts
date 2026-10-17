import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RedService } from './red.service.js';

afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
});

describe('conexión del dispositivo', () => {
  it('detecta el arranque sin conexión y las transiciones sin recargar', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const red = TestBed.inject(RedService);
    expect(red.enLinea()).toBe(false);
    window.dispatchEvent(new Event('online'));
    expect(red.enLinea()).toBe(true);
    window.dispatchEvent(new Event('offline'));
    expect(red.enLinea()).toBe(false);
  });

  it('deja de escuchar eventos al destruir su contexto', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    const red = TestBed.inject(RedService);
    expect(red.enLinea()).toBe(true);
    TestBed.resetTestingModule();
    window.dispatchEvent(new Event('offline'));
    expect(red.enLinea()).toBe(true);
  });
});
