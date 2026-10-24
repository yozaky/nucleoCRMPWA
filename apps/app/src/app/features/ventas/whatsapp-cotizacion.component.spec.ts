import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { NavigationStart, Router } from '@angular/router';
import { of, Subject } from 'rxjs';
import { afterEach, expect, it, vi } from 'vitest';
import { crearId, type CotizacionWhatsapp } from 'shared';
import {
  WhatsappCotizacionComponent,
  ABRIR_WHATSAPP_COTIZACION,
} from './whatsapp-cotizacion.component.js';
import { crearAccesoDiseno } from '../../dev/acceso-diseno.js';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { RedService } from '../../core/red.service.js';
import { CrmComandos } from '../crm/crm-comandos.js';
const disponible: CotizacionWhatsapp = {
  estado: 'disponible',
  enlace_whatsapp: 'https://wa.me/525500000001?text=Cotizacion',
  texto: 'Cotización sintética.',
};
function preparar() {
  const acceso = crearAccesoDiseno(),
    red = signal(true),
    eventos = new Subject<NavigationStart>();
  const request = vi.fn(() => of<CotizacionWhatsapp>(disponible)),
    actividad = vi.fn(async () => ({})),
    navegar = vi.fn();
  TestBed.configureTestingModule({
    imports: [WhatsappCotizacionComponent],
    providers: [
      { provide: AccesoService, useValue: acceso },
      { provide: RedService, useValue: { enLinea: red } },
      { provide: ApiClient, useValue: { request } },
      { provide: Router, useValue: { events: eventos } },
      { provide: ABRIR_WHATSAPP_COTIZACION, useValue: navegar },
    ],
  }).overrideComponent(WhatsappCotizacionComponent, {
    set: { providers: [{ provide: CrmComandos, useValue: { actividad } }] },
  });
  const f = TestBed.createComponent(WhatsappCotizacionComponent);
  for (const [k, v] of Object.entries({
    id: crearId(),
    version: 1,
    clienteId: crearId(),
    folio: 'COT-000001',
  }))
    f.componentRef.setInput(k, v);
  f.detectChanges();
  return { f, c: f.componentInstance, acceso, red, eventos, request, actividad, navegar };
}
afterEach(() => TestBed.resetTestingModule());
it('abre después de comprobar contacto y guardar la solicitud, sin enviar por sí mismo', async () => {
  const p = preparar();
  await p.c.abrir();
  expect(p.actividad).toHaveBeenCalledWith(
    p.c.clienteId(),
    'whatsapp',
    'Se solicitó abrir WhatsApp para la cotización COT-000001.',
  );
  expect(p.navegar).toHaveBeenCalledWith(disponible.enlace_whatsapp);
});
it.each(['sin_consentimiento', 'sin_numero', 'numero_invalido'] as const)(
  'el aviso %s impide abrir y registrar una solicitud',
  async (estado) => {
    const p = preparar();
    p.request.mockReturnValue(of({ estado }));
    await p.c.abrir();
    expect(p.c.aviso()).not.toBe('');
    expect(p.navegar).not.toHaveBeenCalled();
    expect(p.actividad).not.toHaveBeenCalled();
  },
);
it.each(['sesion', 'navegacion', 'destruccion'] as const)(
  'descarta la respuesta si cambia %s',
  async (caso) => {
    const p = preparar(),
      respuesta = new Subject<CotizacionWhatsapp>();
    p.request.mockReturnValue(respuesta);
    const envio = p.c.abrir();
    if (caso === 'sesion') p.acceso.limpiar();
    if (caso === 'navegacion') p.eventos.next(new NavigationStart(1, '/clientes'));
    if (caso === 'destruccion') p.f.destroy();
    respuesta.next(disponible);
    respuesta.complete();
    await envio;
    expect(p.navegar).not.toHaveBeenCalled();
    expect(p.actividad).not.toHaveBeenCalled();
  },
);
it('sin conexión no consulta ni abre y dos pulsaciones simultáneas preparan una sola solicitud', async () => {
  const p = preparar();
  p.red.set(false);
  await p.c.abrir();
  expect(p.request).not.toHaveBeenCalled();
  p.red.set(true);
  p.f.detectChanges();
  const respuesta = new Subject<CotizacionWhatsapp>();
  p.request.mockReturnValue(respuesta);
  const a = p.c.abrir(),
    b = p.c.abrir();
  respuesta.next(disponible);
  respuesta.complete();
  await Promise.all([a, b]);
  expect(p.request).toHaveBeenCalledTimes(1);
  expect(p.navegar).toHaveBeenCalledTimes(1);
});
it('una respuesta cancelada no libera ni abre la solicitud posterior al retomar', async () => {
  const p = preparar(),
    primera = new Subject<CotizacionWhatsapp>(),
    segunda = new Subject<CotizacionWhatsapp>();
  p.request.mockReturnValueOnce(primera).mockReturnValueOnce(segunda);
  const a = p.c.abrir();
  p.eventos.next(new NavigationStart(1, '/clientes'));
  const b = p.c.abrir();
  primera.next(disponible);
  primera.complete();
  await a;
  expect(p.c.guardando()).toBe(true);
  expect(p.navegar).not.toHaveBeenCalled();
  segunda.next(disponible);
  segunda.complete();
  await b;
  expect(p.navegar).toHaveBeenCalledTimes(1);
  expect(p.actividad).toHaveBeenCalledTimes(1);
});
