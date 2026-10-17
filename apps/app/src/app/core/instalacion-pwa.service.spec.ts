import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { ES_NATIVO } from './refresh-store.js';
import { InstalacionPwaService } from './instalacion-pwa.service.js';

afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
});

function preparar(userAgent = 'Android', nativo = false, standalone = false) {
  const modo = Object.assign(new EventTarget(), { matches: standalone });
  const ventana = Object.assign(new EventTarget(), {
    navigator: { userAgent, standalone },
    matchMedia: () => modo,
  });
  TestBed.configureTestingModule({
    providers: [
      { provide: DOCUMENT, useValue: { defaultView: ventana } },
      { provide: ES_NATIVO, useValue: nativo },
    ],
  });
  const servicio = TestBed.inject(InstalacionPwaService);
  servicio.iniciar();
  return { servicio, ventana, modo };
}
function capturar(ventana: EventTarget, prompt = vi.fn(async () => ({ outcome: 'dismissed' }))) {
  const evento = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt });
  ventana.dispatchEvent(evento);
  return { evento, prompt };
}

it('no abre la instalación hasta tocar el botón y solo consume el evento una vez', async () => {
  const { servicio, ventana } = preparar();
  const { evento, prompt } = capturar(ventana);
  expect(evento.defaultPrevented).toBe(true);
  expect(servicio.puedeInstalar()).toBe(true);
  expect(prompt).not.toHaveBeenCalled();
  await servicio.instalar();
  await servicio.instalar();
  expect(prompt).toHaveBeenCalledOnce();
  expect(servicio.puedeInstalar()).toBe(false);
  expect(servicio.aviso()).toContain('después');
});
it('oculta la ayuda en modo instalado y nunca la ofrece en nativo', () => {
  const { servicio, ventana } = preparar('iPhone', true);
  capturar(ventana);
  expect(servicio.iphone()).toBe(false);
  expect(servicio.puedeInstalar()).toBe(false);
});
it('ofrece instrucciones en iPhone y las retira al entrar en modo standalone', () => {
  const { servicio, modo, ventana } = preparar('iPhone');
  expect(servicio.iphone()).toBe(true);
  modo.matches = true;
  ventana.navigator.standalone = false;
  modo.dispatchEvent(new Event('change'));
  expect(servicio.iphone()).toBe(false);
});
it('reconoce navigator.standalone de iPhone al iniciar', () => {
  const { servicio } = preparar('iPhone', false, true);
  expect(servicio.iphone()).toBe(false);
});
it('un evento appinstalled retira botón y mensaje incluso antes de resolver prompt', async () => {
  const { servicio, ventana } = preparar();
  const prompt = vi.fn(async () => {
    ventana.dispatchEvent(new Event('appinstalled'));
    return { outcome: 'accepted' };
  });
  capturar(ventana, prompt);
  await servicio.instalar();
  expect(servicio.puedeInstalar()).toBe(false);
  expect(servicio.aviso()).toBe('');
});
it('una falla de prompt permite usar el menú sin repetir un evento consumido', async () => {
  const { servicio, ventana } = preparar();
  const prompt = vi.fn(async () => {
    throw new Error('Falla sintética privada.');
  });
  capturar(ventana, prompt);
  await servicio.instalar();
  expect(servicio.aviso()).toBe(
    'No se pudo abrir la instalación. Inténtalo desde el menú del navegador.',
  );
  expect(servicio.instalando()).toBe(false);
  await servicio.instalar();
  expect(prompt).toHaveBeenCalledOnce();
});
it('admite navegadores que entregan la decisión mediante userChoice', async () => {
  const { servicio, ventana } = preparar();
  ventana.dispatchEvent(
    Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: async () => {},
      userChoice: Promise.resolve({ outcome: 'dismissed' }),
    }),
  );
  await servicio.instalar();
  expect(servicio.aviso()).toContain('después');
});
it('iniciar dos veces no duplica listeners y destruir elimina la captura', () => {
  const { servicio, ventana } = preparar();
  const eliminar = vi.spyOn(ventana, 'removeEventListener');
  servicio.iniciar();
  TestBed.resetTestingModule();
  expect(eliminar).toHaveBeenCalledTimes(2);
  const { evento } = capturar(ventana);
  expect(evento.defaultPrevented).toBe(false);
});
