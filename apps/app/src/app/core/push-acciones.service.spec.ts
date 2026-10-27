import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { afterEach, expect, it, vi } from 'vitest';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { PushAccionesService } from './push-acciones.service.js';
import { PushNativoService } from './push-nativo.service.js';
import { AccesoService } from './acceso.service.js';
import { SessionService } from './session.service.js';
import { RedService } from './red.service.js';
import { AvisosService } from './avisos.service.js';
afterEach(() => TestBed.resetTestingModule());
async function preparar() {
  let recibir: (datos: unknown) => void = () => {};
  const acceso = crearAccesoDiseno(),
    quitar = vi.fn(async () => {});
  const control = { contexto: 1, enLinea: true, estado: 'activa' };
  const sesion = {
    contextoActual: () => control.contexto,
    estado: () => control.estado,
    restaurar: vi.fn(async () => {}),
    renovar: vi.fn<() => Promise<unknown>>(async () => 'acceso-sintetico'),
  };
  const mostrar = vi.fn(),
    navegar = vi.fn(async () => true);
  const escuchar = vi.fn(async (callback: typeof recibir) => {
    recibir = callback;
    return { remove: quitar };
  });
  TestBed.configureTestingModule({
    providers: [
      { provide: PushNativoService, useValue: { escucharAccion: escuchar } },
      { provide: AccesoService, useValue: acceso },
      { provide: SessionService, useValue: sesion },
      { provide: RedService, useValue: { enLinea: () => control.enLinea } },
      { provide: Router, useValue: { navigateByUrl: navegar } },
      { provide: AvisosService, useValue: { mostrar } },
    ],
  });
  const servicio = TestBed.inject(PushAccionesService);
  servicio.iniciar();
  servicio.iniciar();
  await Promise.resolve();
  return {
    servicio,
    sesion,
    control,
    acceso,
    quitar,
    escuchar,
    mostrar,
    navegar,
    recibir: (datos: unknown) => recibir(datos),
  };
}
it('solo abre el destino fijo después de revalidar cuenta y sesión; inicia y retira una vez', async () => {
  const p = await preparar();
  p.recibir({ ruta: '/notificaciones' });
  await vi.waitFor(() => expect(p.navegar).toHaveBeenCalledWith('/notificaciones'));
  expect(p.sesion.renovar).toHaveBeenCalledOnce();
  expect(p.escuchar).toHaveBeenCalledOnce();
  TestBed.resetTestingModule();
  expect(p.quitar).toHaveBeenCalledOnce();
});
it('ignora URLs, rutas con consulta y destinos de negocio elegidos por el payload', async () => {
  const p = await preparar();
  for (const datos of [
    null,
    {},
    { ruta: 'https://ejemplo.invalid' },
    { ruta: '/notificaciones?cliente=otro' },
    { ruta: '/cobranza' },
  ])
    p.recibir(datos);
  await Promise.resolve();
  expect(p.sesion.renovar).not.toHaveBeenCalled();
  expect(p.navegar).not.toHaveBeenCalled();
});
it('cambiar de cuenta durante la renovación descarta la respuesta anterior', async () => {
  const p = await preparar();
  let resolver: (valor: unknown) => void = () => {};
  p.sesion.renovar.mockImplementation(
    () =>
      new Promise((r) => {
        resolver = r;
      }),
  );
  p.recibir({ ruta: '/notificaciones' });
  await vi.waitFor(() => expect(p.sesion.renovar).toHaveBeenCalledOnce());
  p.control.contexto++;
  resolver('token-sintetico');
  await Promise.resolve();
  await Promise.resolve();
  expect(p.navegar).not.toHaveBeenCalled();
  expect(p.mostrar).not.toHaveBeenCalled();
});
it('sin red no renueva ni abre datos y ofrece una instrucción concreta', async () => {
  const p = await preparar();
  p.control.enLinea = false;
  p.recibir({ ruta: '/notificaciones' });
  expect(p.sesion.renovar).not.toHaveBeenCalled();
  expect(p.navegar).not.toHaveBeenCalled();
  expect(p.mostrar).toHaveBeenCalledWith(
    expect.objectContaining({ message: expect.stringContaining('Conéctate') }),
  );
});
it('el modo de exportación vigente impide abrir la bandeja', async () => {
  const p = await preparar();
  const actual = p.acceso.sesion()!;
  p.sesion.renovar.mockImplementation(async () => {
    p.acceso.confirmar(actual.perfil, { ...actual.suscripcion, modo: 'exportacion' });
  });
  p.recibir({ ruta: '/notificaciones' });
  await vi.waitFor(() => expect(p.mostrar).toHaveBeenCalledOnce());
  expect(p.navegar).not.toHaveBeenCalled();
});
it('una sesión revocada dirige a acceso después de retirar el contexto', async () => {
  const p = await preparar();
  p.sesion.renovar.mockImplementation(async () => {
    p.acceso.limpiar();
    p.control.contexto++;
    p.control.estado = 'sin-sesion';
    throw new Error('Fallo sintético');
  });
  p.recibir({ ruta: '/notificaciones' });
  await vi.waitFor(() => expect(p.navegar).toHaveBeenCalledWith('/acceso'));
});
