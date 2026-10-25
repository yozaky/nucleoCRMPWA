import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { NavigationStart, Router } from '@angular/router';
import { of, Subject, throwError, type Observable } from 'rxjs';
import { afterEach, expect, it, vi } from 'vitest';
import { crearId, recordatorioCobroRespuestaSchema, recordatoriosCobroListaSchema } from 'shared';
import { CobrosHoyPage, ABRIR_WHATSAPP_COBRO } from './cobros-hoy.page.js';
import { crearAccesoDiseno } from '../../dev/acceso-diseno.js';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { RedService } from '../../core/red.service.js';
import { ApiError } from '../../core/api-error.js';
type Lista = ReturnType<typeof recordatoriosCobroListaSchema.parse>;
type Cobro = Lista['datos'][number];
function preparar() {
  const acceso = crearAccesoDiseno(),
    red = signal(true),
    eventos = new Subject<NavigationStart>(),
    navegar = vi.fn();
  const fila = recordatorioCobroRespuestaSchema.parse({
    id: crearId(),
    empresa_id: acceso.sesion()!.perfil.empresa.id,
    version: 1,
    creado_en: '2026-10-25T18:00:00Z',
    actualizado_en: '2026-10-25T18:00:00Z',
    creado_por: null,
    actualizado_por: null,
    eliminado_en: null,
    nota_venta_id: crearId(),
    cliente_id: crearId(),
    destinatario_id: acceso.sesion()!.perfil.membresia.id,
    programado_para: '2026-10-25',
    tipo: 'vence_hoy',
    canal: 'whatsapp_manual',
    estado: 'notificado',
    mensaje_sugerido: 'Saldo de $100.01.',
    atendido_en: null,
    cliente_nombre: 'Papelería sintética',
    nota_folio: 'NV-000001',
    saldo: '100.01',
    fecha_vencimiento: '2026-10-25',
    enlace_whatsapp: 'https://wa.me/525555555555?text=Saldo',
  });
  const lista: Lista = { fecha: '2026-10-25', datos: [fila], siguiente_cursor: null };
  const request = vi.fn<(...args: unknown[]) => Observable<unknown>>(() => of(lista));
  TestBed.configureTestingModule({
    imports: [CobrosHoyPage],
    providers: [
      { provide: AccesoService, useValue: acceso },
      { provide: RedService, useValue: { enLinea: red } },
      { provide: ApiClient, useValue: { request } },
      { provide: Router, useValue: { events: eventos } },
      { provide: ABRIR_WHATSAPP_COBRO, useValue: navegar },
    ],
  }).overrideComponent(CobrosHoyPage, { set: { template: '' } });
  const f = TestBed.createComponent(CobrosHoyPage);
  f.detectChanges();
  return { f, c: f.componentInstance, acceso, red, eventos, navegar, request, fila, lista };
}
afterEach(() => TestBed.resetTestingModule());
it('consulta la fecha del servidor y reinicia cursor al buscar o cambiar estado', () => {
  const p = preparar();
  expect(p.c.datos()?.fecha).toBe('2026-10-25');
  p.c.datos.set({ ...p.lista, siguiente_cursor: crearId() });
  p.c.avanzar();
  p.f.detectChanges();
  expect(p.request.mock.lastCall?.[3]).toMatchObject({
    params: { limit: 50, cursor: p.c.cursores()[1] },
  });
  p.c.buscar('Papelería');
  p.f.detectChanges();
  expect(p.c.cursores()).toEqual([null]);
  p.c.cambiarVista('enviados');
  p.f.detectChanges();
  expect(p.request.mock.lastCall?.[3]).toMatchObject({
    params: { estado: 'enviado', q: 'Papelería' },
  });
});
it('vuelve a comprobar contacto al abrir y no confirma el envío automáticamente', async () => {
  const p = preparar();
  p.c.ver(p.fila);
  p.request.mockReturnValue(
    of({ ...p.fila, saldo: '60.00', mensaje_sugerido: 'Saldo de $60.00.' }),
  );
  await p.c.abrirWhatsapp();
  expect(p.navegar).toHaveBeenCalledWith(p.fila.enlace_whatsapp);
  expect(p.c.seleccion()?.saldo).toBe('60.00');
  expect(p.request.mock.lastCall?.[1]).toBe(`/recordatorios-cobro/${p.fila.id}/whatsapp`);
  expect(p.c.seleccion()?.estado).toBe('notificado');
});
it('confirmar es una acción separada que recarga los avisos después de comprobar el resultado', async () => {
  const p = preparar();
  p.c.ver(p.fila);
  p.request.mockReturnValueOnce(of({ ...p.fila, version: 2, estado: 'enviado' }));
  await p.c.confirmarEnvio();
  expect(p.c.aviso()).toContain('confirmación');
  expect(p.c.seleccion()).toBeNull();
  expect(p.navegar).not.toHaveBeenCalled();
  p.f.detectChanges();
  expect(p.request.mock.lastCall?.[0]).toBe('GET');
});
it.each(['sesion', 'red', 'ruta', 'cerrar', 'destruir'] as const)(
  'no abre una respuesta tardía al cambiar %s',
  async (caso) => {
    const p = preparar();
    p.c.ver(p.fila);
    const respuesta = new Subject<Cobro>();
    p.request.mockReturnValue(respuesta);
    const promesa = p.c.abrirWhatsapp();
    if (caso === 'sesion') p.acceso.limpiar();
    if (caso === 'red') p.red.set(false);
    if (caso === 'ruta') p.eventos.next(new NavigationStart(1, '/clientes'));
    if (caso === 'cerrar') p.c.cerrarMensaje();
    if (caso === 'destruir') p.f.destroy();
    respuesta.next(p.fila);
    respuesta.complete();
    await promesa;
    expect(p.navegar).not.toHaveBeenCalled();
  },
);
it('dos pulsaciones preparan un enlace y una solicitud anterior no libera la siguiente', async () => {
  const p = preparar();
  p.c.ver(p.fila);
  const a = new Subject<Cobro>(),
    b = new Subject<Cobro>();
  p.request.mockReturnValueOnce(a).mockReturnValueOnce(b);
  const anterior = p.c.abrirWhatsapp();
  await p.c.abrirWhatsapp();
  p.c.cerrarMensaje();
  p.c.ver(p.fila);
  const actual = p.c.abrirWhatsapp();
  a.next(p.fila);
  a.complete();
  await anterior;
  expect(p.c.ocupado()).toBe('whatsapp');
  expect(p.navegar).not.toHaveBeenCalled();
  b.next(p.fila);
  b.complete();
  await actual;
  expect(p.navegar).toHaveBeenCalledTimes(1);
});
it('ni abre una copia ajena ni confirma otro aviso', async () => {
  const p = preparar();
  p.c.ver(p.fila);
  p.request.mockReturnValue(of({ ...p.fila, id: crearId() }));
  await p.c.abrirWhatsapp();
  expect(p.navegar).not.toHaveBeenCalled();
  expect(p.c.errorOperacion()).not.toBe('');
  p.request.mockReturnValue(of({ ...p.fila, id: crearId(), version: 2, estado: 'enviado' }));
  await p.c.confirmarEnvio();
  expect(p.c.aviso()).toBe('');
  expect(p.c.errorOperacion()).not.toBe('');
});
it('un rechazo de contacto o una respuesta incierta conserva el error sin afirmar envío', async () => {
  const p = preparar();
  p.c.ver(p.fila);
  p.request.mockReturnValue(
    throwError(() => new ApiError(404, 'NO_ENCONTRADO', 'El aviso ya no está disponible.')),
  );
  await p.c.abrirWhatsapp();
  expect(p.c.errorOperacion()).toContain('no está disponible');
  expect(p.navegar).not.toHaveBeenCalled();
  p.request.mockReturnValue(throwError(() => new Error('Fallo sintético')));
  await p.c.confirmarEnvio();
  expect(p.c.errorOperacion()).toContain('comprobar su estado');
  expect(p.c.aviso()).toBe('');
});
it('sin conexión o permiso no solicita acciones y retira las copias privadas', async () => {
  const p = preparar();
  p.c.ver(p.fila);
  p.red.set(false);
  await p.c.abrirWhatsapp();
  await p.c.confirmarEnvio();
  p.f.detectChanges();
  expect(p.c.datos()).toBeNull();
  expect(p.c.seleccion()).toBeNull();
  expect(p.request).toHaveBeenCalledTimes(1);
  p.red.set(true);
  const s = p.acceso.sesion();
  expect(s).not.toBeNull();
  if (s)
    p.acceso.confirmar(
      { ...s.perfil, permisos: s.perfil.permisos.filter((p) => p.clave !== 'cobranza.cobrar') },
      s.suscripcion,
    );
  p.request.mockReturnValue(of(p.lista));
  p.f.detectChanges();
  p.c.ver(p.fila);
  expect(p.c.puedeAtender()).toBe(false);
  const anteriores = p.request.mock.calls.length;
  await p.c.abrirWhatsapp();
  expect(p.request).toHaveBeenCalledTimes(anteriores);
});
it('descarta una colección de otra empresa y una lectura anterior tras cambiar contexto', () => {
  const p = preparar();
  const respuesta = new Subject<Lista>();
  p.request.mockReturnValue(respuesta);
  p.c.actualizar();
  p.f.detectChanges();
  p.red.set(false);
  respuesta.next(p.lista);
  p.f.detectChanges();
  expect(p.c.datos()).toBeNull();
  p.request.mockReturnValue(of({ ...p.lista, datos: [{ ...p.fila, empresa_id: crearId() }] }));
  p.red.set(true);
  p.f.detectChanges();
  expect(p.c.datos()).toBeNull();
  expect(p.c.error()).toContain('no corresponden');
});
