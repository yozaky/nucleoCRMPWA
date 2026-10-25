import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { NavigationStart, Router } from '@angular/router';
import { of, Subject, throwError, type Observable } from 'rxjs';
import { afterEach, expect, it, vi } from 'vitest';
import { crearId, configuracionCobranzaRespuestaSchema } from 'shared';
import { ConfiguracionCobranzaPage, entradaConfiguracion } from './configuracion-cobranza.page.js';
import { crearAccesoDiseno } from '../../dev/acceso-diseno.js';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { RedService } from '../../core/red.service.js';
import { ApiError } from '../../core/api-error.js';
function preparar() {
  const acceso = crearAccesoDiseno(),
    red = signal(true),
    eventos = new Subject<NavigationStart>();
  const fila = configuracionCobranzaRespuestaSchema.parse({
    id: crearId(),
    empresa_id: acceso.sesion()!.perfil.empresa.id,
    version: 1,
    creado_en: '2026-10-25T18:00:00Z',
    actualizado_en: '2026-10-25T18:00:00Z',
    creado_por: null,
    actualizado_por: null,
    eliminado_en: null,
    dias_recordatorio: [-3, 0, 3],
    notificar_push: true,
    hora_aviso: '09:00:00',
    zona_horaria: 'America/Mexico_City',
  });
  const request = vi.fn<(...args: unknown[]) => Observable<unknown>>(() => of(fila));
  TestBed.configureTestingModule({
    imports: [ConfiguracionCobranzaPage],
    providers: [
      { provide: AccesoService, useValue: acceso },
      { provide: RedService, useValue: { enLinea: red } },
      { provide: ApiClient, useValue: { request } },
      { provide: Router, useValue: { events: eventos } },
    ],
  }).overrideComponent(ConfiguracionCobranzaPage, { set: { template: '' } });
  const f = TestBed.createComponent(ConfiguracionCobranzaPage);
  f.detectChanges();
  return { f, c: f.componentInstance, acceso, red, eventos, request, fila };
}
afterEach(() => TestBed.resetTestingModule());
it('valida enteros distintos y hora; vacío suspende y conserva la preferencia de avisos', () => {
  const p = preparar();
  expect(entradaConfiguracion(p.fila, '', '10:30')).toEqual({
    version: 1,
    dias_recordatorio: [],
    hora_aviso: '10:30:00',
    notificar_push: true,
  });
  for (const d of ['0,0', '3.1', '1e2', '1,', '366', '-366'])
    expect(entradaConfiguracion(p.fila, d, '09:00')).toBeNull();
  expect(entradaConfiguracion(p.fila, '0', '25:00')).toBeNull();
});
it('adopta solo una respuesta del mismo registro y versión siguiente', async () => {
  const p = preparar();
  p.c.dias.set('0, 7');
  p.c.hora.set('10:15');
  p.request.mockReturnValueOnce(
    of({ ...p.fila, version: 2, dias_recordatorio: [0, 7], hora_aviso: '10:15:00' }),
  );
  await p.c.guardar();
  expect(p.c.aviso()).toContain('guardada');
  expect(p.request.mock.lastCall?.[3]).toMatchObject({
    body: { version: 1, dias_recordatorio: [0, 7], hora_aviso: '10:15:00', notificar_push: true },
  });
});
it('conserva el texto ante conflicto para compararlo antes de volver a consultar', async () => {
  const p = preparar();
  p.c.dias.set('0, 9');
  p.request.mockReturnValueOnce(throwError(() => new ApiError(409, 'VERSION_CONFLICT', 'Cambió.')));
  await p.c.guardar();
  expect(p.c.error()).toContain('cambió');
  expect(p.c.dias()).toBe('0, 9');
});
it.each(['red', 'sesion', 'ruta', 'destruir'] as const)(
  'descarta el guardado tardío al cambiar %s',
  async (caso) => {
    const p = preparar(),
      respuesta = new Subject<unknown>();
    p.request.mockReturnValueOnce(respuesta);
    const promesa = p.c.guardar();
    if (caso === 'red') p.red.set(false);
    if (caso === 'sesion') p.acceso.limpiar();
    if (caso === 'ruta') p.eventos.next(new NavigationStart(1, '/clientes'));
    if (caso === 'destruir') p.f.destroy();
    respuesta.next({ ...p.fila, version: 2 });
    respuesta.complete();
    await promesa;
    expect(p.c.aviso()).toBe('');
  },
);
