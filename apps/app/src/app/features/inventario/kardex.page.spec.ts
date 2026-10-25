import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ActivatedRoute, NavigationStart, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError, type Observable } from 'rxjs';
import { afterEach, expect, it, vi } from 'vitest';
import { crearId, movimientoKardexSchema } from 'shared';
import { KardexPage } from './kardex.page.js';
import { comprobarKardex, tipoMovimiento } from './presentacion-inventario.js';
import { crearAccesoDiseno } from '../../dev/acceso-diseno.js';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { RedService } from '../../core/red.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { KardexGuardado } from '../../data/kardex-guardado.js';
function preparar() {
  vi.spyOn(KardexGuardado.prototype, 'guardar').mockResolvedValue('2026-10-25T18:00:00Z');
  vi.spyOn(KardexGuardado.prototype, 'leer').mockResolvedValue(null);
  const acceso = crearAccesoDiseno(),
    perfil = acceso.sesion()!.perfil,
    red = signal(true),
    eventos = new Subject<NavigationStart>(),
    parametros = new BehaviorSubject(convertToParamMap({}));
  const fila = movimientoKardexSchema.parse({
    id: crearId(),
    empresa_id: perfil.empresa.id,
    creado_en: '2026-10-25T18:00:00Z',
    actualizado_en: '2026-10-25T18:00:00Z',
    creado_por: perfil.membresia.id,
    actualizado_por: null,
    version: 1,
    almacen_id: crearId(),
    producto_id: crearId(),
    tipo: 'entrada',
    cantidad: '0.001',
    costo_unitario: '2.01',
    motivo: 'Entrada sintética',
    ref_tipo: null,
    ref_id: null,
    ref_partida_id: null,
    revierte_a: null,
    ocurrio_en: '2026-10-25T18:00:00Z',
    existencia_resultante: '0.001',
  });
  const consulta = new BehaviorSubject(
      convertToParamMap({ producto_id: fila.producto_id, almacen_id: fila.almacen_id }),
    ),
    lista = { datos: [fila], siguiente_cursor: null },
    request = vi.fn<(...args: unknown[]) => Observable<unknown>>(() => of(lista));
  const ambito = {
    contexto: {
      empresa_id: perfil.empresa.id,
      usuario_id: perfil.usuario.id,
      membresia_id: perfil.membresia.id,
    },
  };
  const dispositivo = {
    abrir: async () => ({
      actual: () => ambito,
      vigente: () => true,
      base: {
        meta: { get: async () => ({ valor: 'huella-sintetica' }) },
        entidad: () => ({ get: async () => undefined }),
        comprobarContexto: async () => {},
        transaction: async (_m: unknown, _t: unknown, f: () => Promise<unknown>) => f(),
      },
    }),
  };
  TestBed.configureTestingModule({
    imports: [KardexPage],
    providers: [
      { provide: AccesoService, useValue: acceso },
      { provide: RedService, useValue: { enLinea: red } },
      { provide: ApiClient, useValue: { request } },
      { provide: DatosDispositivoService, useValue: dispositivo },
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: { paramMap: parametros.value, queryParamMap: consulta.value },
          paramMap: parametros,
          queryParamMap: consulta,
        },
      },
      { provide: Router, useValue: { events: eventos } },
    ],
  }).overrideComponent(KardexPage, { set: { template: '' } });
  const f = TestBed.createComponent(KardexPage);
  f.detectChanges();
  return {
    f,
    c: f.componentInstance,
    request,
    fila,
    lista,
    acceso,
    red,
    eventos,
    parametros,
    consulta,
  };
}
afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
});
it('consulta producto y almacén, búsqueda y cursor sin mezclar cantidades', async () => {
  const p = preparar();
  await vi.waitFor(() => expect(p.c.datos()).toEqual(p.lista));
  expect(p.request.mock.lastCall?.[3]).toMatchObject({
    params: { producto_id: p.fila.producto_id, almacen_id: p.fila.almacen_id },
  });
  expect(p.c.cantidad(p.fila.cantidad)).toBe('0.001');
  p.c.datos.set({ ...p.lista, siguiente_cursor: p.fila.id });
  p.c.avanzar();
  p.f.detectChanges();
  await vi.waitFor(() =>
    expect(p.request.mock.lastCall?.[3]).toMatchObject({ params: { cursor: p.fila.id } }),
  );
  p.c.buscar('Revisión');
  p.f.detectChanges();
  expect(p.c.cursores()).toEqual([null]);
  await vi.waitFor(() =>
    expect(p.request.mock.lastCall?.[3]).toMatchObject({ params: { q: 'Revisión' } }),
  );
});
it.each(['sesion', 'red', 'ruta', 'salir', 'destruir'] as const)(
  'descarta una respuesta tardía al cambiar %s',
  async (caso) => {
    const p = preparar();
    await vi.waitFor(() => expect(p.c.datos()).not.toBeNull());
    const respuesta = new Subject<typeof p.lista>();
    p.request.mockReturnValue(respuesta);
    p.c.actualizar();
    p.f.detectChanges();
    if (caso === 'sesion') p.acceso.limpiar();
    if (caso === 'red') p.red.set(false);
    if (caso === 'ruta') p.eventos.next(new NavigationStart(2, '/clientes'));
    if (caso === 'salir') p.c.ionViewWillLeave();
    if (caso === 'destruir') p.f.destroy();
    respuesta.next(p.lista);
    respuesta.complete();
    await new Promise((r) => setTimeout(r, 0));
    expect(p.c.datos()).toBeNull();
  },
);
it('el detalle valida id y evita proyectar costos no autorizados', async () => {
  const p = preparar();
  await vi.waitFor(() => expect(p.c.datos()).not.toBeNull());
  p.request.mockReturnValue(of(p.fila));
  p.parametros.next(convertToParamMap({ id: p.fila.id }));
  p.f.detectChanges();
  await vi.waitFor(() => expect(p.c.detalle()?.id).toBe(p.fila.id));
  expect(p.request.mock.lastCall?.[1]).toBe('/inventario/movimientos/' + p.fila.id);
  const d = comprobarKardex(
    p.lista,
    p.fila.empresa_id,
    p.fila.almacen_id,
    p.fila.producto_id,
    false,
  );
  expect(d.datos[0]).not.toHaveProperty('costo_unitario');
  expect(tipoMovimiento({ ...p.fila, revierte_a: crearId() })).toBe('Reverso');
});
it('rechaza otra empresa, producto, almacén, orden duplicado y cursor incongruente', () => {
  const p = preparar();
  for (const campo of ['empresa_id', 'almacen_id', 'producto_id'] as const)
    expect(() =>
      comprobarKardex(
        { ...p.lista, datos: [{ ...p.fila, [campo]: crearId() }] },
        p.fila.empresa_id,
        p.fila.almacen_id,
        p.fila.producto_id,
        true,
      ),
    ).toThrow('historia');
  for (const pagina of [
    { datos: [p.fila, p.fila], siguiente_cursor: null },
    { ...p.lista, siguiente_cursor: crearId() },
  ])
    expect(() =>
      comprobarKardex(pagina, p.fila.empresa_id, p.fila.almacen_id, p.fila.producto_id, true),
    ).toThrow('historia');
});
it('sin red publica solo la consulta guardada, sin solicitar el API', async () => {
  const p = preparar();
  await vi.waitFor(() => expect(p.c.datos()).not.toBeNull());
  vi.mocked(KardexGuardado.prototype.leer).mockResolvedValue({
    pagina: p.lista,
    guardada_en: '2026-10-25T18:00:00Z',
  });
  p.request.mockClear();
  p.red.set(false);
  p.f.detectChanges();
  await vi.waitFor(() => expect(p.c.desdeCopia()).toBe(true));
  expect(p.c.datos()).toEqual(p.lista);
  expect(p.request).not.toHaveBeenCalled();
});
it('una respuesta 403 no se reemplaza por una copia autorizada anteriormente', async () => {
  const p = preparar();
  await vi.waitFor(() => expect(p.c.datos()).not.toBeNull());
  vi.mocked(KardexGuardado.prototype.leer).mockResolvedValue({
    pagina: p.lista,
    guardada_en: '2026-10-25T18:00:00Z',
  });
  p.request.mockReturnValue(
    throwError(() => new ApiError(403, 'SIN_PERMISO', 'Consulta rechazada.')),
  );
  p.c.actualizar();
  p.f.detectChanges();
  await vi.waitFor(() => expect(p.c.error()).toBe('Consulta rechazada.'));
  expect(p.c.datos()).toBeNull();
  expect(KardexGuardado.prototype.leer).not.toHaveBeenCalled();
});
