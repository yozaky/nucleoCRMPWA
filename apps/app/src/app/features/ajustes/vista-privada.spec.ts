import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { authMensajeRespuestaSchema } from 'shared';
import { afterEach, expect, it, vi } from 'vitest';
import { crearAccesoDiseno } from '../../dev/acceso-diseno.js';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { RedService } from '../../core/red.service.js';
import { SessionService } from '../../core/session.service.js';
import { VistaPrivada } from './vista-privada.js';
afterEach(() => TestBed.resetTestingModule());
function preparar() {
  const acceso = crearAccesoDiseno(),
    enLinea = signal(true),
    generacion = signal(1),
    ruta = signal('/privacidad/uno');
  const peticiones: Subject<{ mensaje: string }>[] = [];
  const api = {
    request: vi.fn(() => {
      const r = new Subject<{ mensaje: string }>();
      peticiones.push(r);
      return r;
    }),
  };
  const retirar = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: AccesoService, useValue: acceso },
      { provide: ApiClient, useValue: api },
      { provide: RedService, useValue: { enLinea } },
      { provide: SessionService, useValue: { contextoActual: () => generacion() } },
    ],
  });
  const vista = TestBed.runInInjectionContext(
    () => new VistaPrivada(() => ruta(), authMensajeRespuestaSchema, retirar),
  );
  TestBed.tick();
  return { acceso, enLinea, generacion, ruta, peticiones, api, retirar, vista };
}
async function esperar(comprobar: () => void) {
  await vi.waitFor(() => {
    TestBed.tick();
    comprobar();
  });
}
it('descarta una lectura tardía al cambiar la ruta privada', async () => {
  const p = preparar();
  p.ruta.set('/privacidad/dos');
  TestBed.tick();
  p.peticiones[0]?.next({ mensaje: 'Dato del contexto anterior' });
  p.peticiones[1]?.next({ mensaje: 'Dato vigente' });
  await esperar(() => expect(p.vista.datos()).toEqual({ mensaje: 'Dato vigente' }));
  expect(p.retirar).toHaveBeenCalledTimes(2);
});
it('un 403 retira datos y captura en memoria', async () => {
  const p = preparar();
  p.peticiones[0]?.next({ mensaje: 'Privado' });
  await esperar(() => expect(p.vista.datos()).not.toBeNull());
  const carga = p.vista.cargar();
  p.peticiones[1]?.error(new ApiError(403, 'SIN_PERMISO', 'Permiso retirado'));
  await carga;
  expect(p.vista.datos()).toBeNull();
  expect(p.vista.error()).toBe('Permiso retirado');
  expect(p.retirar).toHaveBeenCalledTimes(2);
});
it('una escritura incierta bloquea repetición hasta volver a consultar', async () => {
  const p = preparar();
  p.peticiones[0]?.next({ mensaje: 'Consulta' });
  await esperar(() => expect(p.vista.cargando()).toBe(false));
  const escritura = p.vista.escribir(
    'POST',
    '/privacidad/uno',
    authMensajeRespuestaSchema,
    {},
    'Guardado',
  );
  p.peticiones[1]?.error(new ApiError(0, 'SIN_CONEXION', 'Sin red'));
  await escritura;
  expect(p.vista.habilitado()).toBe(false);
  expect(p.retirar).toHaveBeenCalledTimes(1);
  const carga = p.vista.cargar();
  p.peticiones[2]?.next({ mensaje: 'Versión actual' });
  await carga;
  expect(p.vista.habilitado()).toBe(true);
});
it('una nueva sesión del mismo usuario cancela confirmación y respuestas anteriores', async () => {
  const p = preparar();
  p.peticiones[0]?.next({ mensaje: 'Anterior' });
  await esperar(() => expect(p.vista.datos()).not.toBeNull());
  const confirmar = p.vista.confirmar('Guardar', 'Revisar');
  p.generacion.set(2);
  TestBed.tick();
  expect(await confirmar).toBe(false);
  expect(p.vista.datos()).toBeNull();
  expect(p.vista.dialogo()).toBeNull();
});
it('sin red conserva datos efímeros y exige consulta al reconectar', async () => {
  const p = preparar();
  p.peticiones[0]?.next({ mensaje: 'Última consulta' });
  await esperar(() => expect(p.vista.cargando()).toBe(false));
  p.enLinea.set(false);
  TestBed.tick();
  expect(p.vista.datos()).not.toBeNull();
  expect(p.vista.habilitado()).toBe(false);
  p.enLinea.set(true);
  TestBed.tick();
  expect(p.vista.requiereConsulta()).toBe(true);
  expect(p.vista.habilitado()).toBe(false);
});
