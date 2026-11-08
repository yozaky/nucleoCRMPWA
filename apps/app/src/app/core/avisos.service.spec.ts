import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './api-error.js';
import { AvisosService } from './avisos.service.js';

afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
});
describe('avisos centrales', () => {
  it('conserva solo el texto público y permite cerrar el aviso actual', () => {
    const avisos = TestBed.inject(AvisosService);
    avisos.mostrar(new ApiError(409, 'VERSION_CONFLICT', 'Actualiza los datos.'));
    const aviso = avisos.lista()[0];
    expect(aviso).toMatchObject({ mensaje: 'Actualiza los datos.' });
    expect(aviso).not.toHaveProperty('code');
    if (!aviso) throw new Error('Falta el aviso.');
    avisos.cerrar(aviso.id);
    expect(avisos.lista()).toEqual([]);
  });
  it('un cierre viejo no elimina el mensaje nuevo durante una transición', () => {
    const avisos = TestBed.inject(AvisosService);
    avisos.mostrar(new ApiError(409, 'VERSION_CONFLICT', 'Actualiza los datos.'));
    const anterior = avisos.lista()[0]?.id ?? 0;
    avisos.mostrar(new ApiError(426, 'ACTUALIZAR_APP', 'Actualiza la aplicación.'));
    avisos.cerrar(anterior);
    expect(avisos.lista()[0]?.mensaje).toBe('Actualiza la aplicación.');
  });
  it('agrupa el mismo error concurrente y permite uno nuevo después', () => {
    const avisos = TestBed.inject(AvisosService);
    const ahora = Date.now();
    const reloj = vi.spyOn(Date, 'now').mockReturnValue(ahora);
    const fallo = new ApiError(403, 'SIN_PERMISO', 'No tienes permiso.');
    avisos.mostrar(fallo);
    const id = avisos.lista()[0]?.id;
    avisos.mostrar(fallo);
    avisos.mostrar(new ApiError(403, 'SIN_PERMISO', 'No tienes permiso.'));
    expect(avisos.lista()[0]?.id).toBe(id);
    reloj.mockReturnValue(ahora + 1001);
    avisos.mostrar(new ApiError(403, 'SIN_PERMISO', 'No tienes permiso.'));
    expect(avisos.lista()[0]?.id).not.toBe(id);
  });
  it('muestra mensajes de texto directo y permite cerrarlos', () => {
    const avisos = TestBed.inject(AvisosService);
    avisos.mostrarMensaje('Mensaje informativo para el usuario.');
    expect(avisos.lista()[0]?.mensaje).toBe('Mensaje informativo para el usuario.');
    const id = avisos.lista()[0]?.id ?? 0;
    avisos.cerrar(id);
    expect(avisos.lista()).toEqual([]);
  });
});
