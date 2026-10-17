import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '../core/api-error.js';
import { AvisosService } from '../core/avisos.service.js';
import { SessionService } from '../core/session.service.js';
import { CerrarSesionComponent } from './cerrar-sesion.component.js';

const cerrar = vi.fn<() => Promise<void>>();
const tokenActual = vi.fn<() => string | null>();
beforeEach(() => {
  cerrar.mockReset().mockResolvedValue();
  tokenActual.mockReset().mockReturnValue(null);
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: SessionService, useValue: { cerrar, tokenActual } }],
  });
});
afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
});

it('espera el cierre antes de navegar al acceso', async () => {
  const componente = TestBed.createComponent(CerrarSesionComponent).componentInstance;
  const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  await componente.cerrar();
  expect(cerrar).toHaveBeenCalledOnce();
  expect(navegar).toHaveBeenCalledWith('/acceso', { replaceUrl: true });
});
it('conserva la pantalla si el contrato de pendientes impide cerrar', async () => {
  const componente = TestBed.createComponent(CerrarSesionComponent).componentInstance;
  const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  tokenActual.mockReturnValue('sesion-activa');
  cerrar.mockRejectedValueOnce(
    new ApiError(409, 'ESTADO_INVALIDO', 'Revisa los cambios pendientes antes de cerrar sesión.'),
  );
  await componente.cerrar();
  expect(navegar).not.toHaveBeenCalled();
  expect(TestBed.inject(AvisosService).lista()[0]?.mensaje).toContain('pendientes');
  expect(componente.cerrando()).toBe(false);
});
it('informa la falla remota y sale después de limpiar la sesión local', async () => {
  const componente = TestBed.createComponent(CerrarSesionComponent).componentInstance;
  const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  cerrar.mockRejectedValueOnce(
    new ApiError(0, 'SIN_CONEXION', 'No hay conexión. Vuelve a intentar.'),
  );
  await componente.cerrar();
  expect(navegar).toHaveBeenCalledOnce();
  expect(TestBed.inject(AvisosService).lista()[0]?.mensaje).toContain('conexión');
});
