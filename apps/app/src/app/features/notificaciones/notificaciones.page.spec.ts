import { TestBed } from '@angular/core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { of, throwError } from 'rxjs';
import { provideRouter } from '@angular/router';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { RedService } from '../../core/red.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { PreferenciasService } from '../../core/preferencias.service.js';
import { AvisosService } from '../../core/avisos.service.js';
import { crearAccesoDiseno } from '../../dev/acceso-diseno.js';
import { NotificacionesPage } from './notificaciones.page.js';

afterEach(() => TestBed.resetTestingModule());

function preparar(enLinea = true) {
  const acceso = crearAccesoDiseno();
  const avisos = { mostrarMensaje: vi.fn() };
  const request = vi.fn().mockReturnValue(
    of({
      id: '0199ab00-0000-7000-8000-000000000010',
      version: 1,
      tipo: 'sistema',
      creado_en: '2026-11-16T12:00:00.000Z',
      leida_en: null,
      titulo: 'Aviso de Núcleo',
      cuerpo: 'Hay información pendiente por revisar.',
      destino: 'inicio',
    }),
  );

  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      NotificacionesPage,
      { provide: AccesoService, useValue: acceso },
      { provide: RedService, useValue: { enLinea: () => enLinea } },
      { provide: ApiClient, useValue: { request } },
      { provide: DatosDispositivoService, useValue: { abrir: vi.fn() } },
      { provide: PreferenciasService, useValue: { texto: () => 'normal' } },
      { provide: AvisosService, useValue: avisos },
    ],
  });

  const pagina = TestBed.inject(NotificacionesPage);
  return { acceso, avisos, request, pagina };
}

it('probar envía aviso de prueba al servidor y muestra confirmación', async () => {
  const { pagina, request, avisos } = preparar(true);

  await pagina.probar();

  expect(request).toHaveBeenCalledWith(
    'POST',
    '/notificaciones/probar',
    expect.anything(),
    expect.objectContaining({ silenciosa: true }),
  );
  expect(pagina.mensajePrueba()).toContain('Notificación de prueba');
  expect(avisos.mostrarMensaje).toHaveBeenCalledWith(
    expect.stringContaining('Notificación de prueba'),
    expect.anything(),
  );
  expect(pagina.probando()).toBe(false);
});

it('probar no hace nada si no hay conexión a internet', async () => {
  const { pagina, request } = preparar(false);

  await pagina.probar();

  expect(request).not.toHaveBeenCalled();
});

it('muestra mensaje de error si la petición falla', async () => {
  const { pagina, request } = preparar(true);
  request.mockReturnValue(throwError(() => new Error('Error de red')));

  await pagina.probar();

  expect(pagina.error()).toContain('No se pudo enviar la notificación de prueba');
  expect(pagina.probando()).toBe(false);
});
