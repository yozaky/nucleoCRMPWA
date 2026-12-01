import { TestBed } from '@angular/core/testing';
import { Dexie } from 'dexie';
import { signal } from '@angular/core';
import { ActivatedRoute, NavigationStart, Router, convertToParamMap } from '@angular/router';
import { Subject, of, throwError, type Observable } from 'rxjs';
import { afterEach, it, expect, vi } from 'vitest';
import { crearId, movimientoRespuestaSchema, type InventarioComando } from 'shared';
import { MovimientoFormularioPage } from './movimiento-formulario.page.js';
import { crearAccesoDiseno } from '../../dev/acceso-diseno.js';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { RedService } from '../../core/red.service.js';
import { SyncService } from '../../core/sync.service.js';
import { ExistenciasLocales, type PaginaExistencias } from '../../data/existencias-locales.js';
import { IntencionInventario } from '../../data/intencion-inventario.js';
async function preparar(pendiente = false) {
  const acceso = crearAccesoDiseno(),
    perfil = acceso.sesion()!.perfil,
    red = signal(true),
    eventos = new Subject<NavigationStart>(),
    sync = vi.fn();
  const almacen = crearId(),
    producto = crearId(),
    clave = crearId(),
    comando: InventarioComando = {
      tipo: 'entrada',
      entrada: {
        almacen_id: almacen,
        producto_id: producto,
        cantidad: '0.001',
        costo_unitario: '2.01',
        motivo: 'Entrada sintética',
      },
    },
    intento = { clave, comando };
  const movimiento = movimientoRespuestaSchema.parse({
      id: crearId(),
      empresa_id: perfil.empresa.id,
      creado_en: '2026-10-25T18:00:00Z',
      actualizado_en: '2026-10-25T18:00:00Z',
      creado_por: perfil.membresia.id,
      actualizado_por: null,
      version: 1,
      almacen_id: almacen,
      producto_id: producto,
      tipo: 'entrada',
      cantidad: '0.001',
      costo_unitario: '2.01',
      motivo: 'Entrada sintética',
      ref_tipo: null,
      ref_id: null,
      ref_partida_id: null,
      revierte_a: null,
      ocurrio_en: '2026-10-25T18:00:00Z',
    }),
    confirmacion = { movimiento, captura_coincide: true };
  const pagina: PaginaExistencias = {
    listo: true,
    actualizando: false,
    incompleta: false,
    almacenes: [{ id: almacen, nombre: 'Principal', es_principal: true }],
    almacen_id: almacen,
    filas: [
      {
        almacen_id: almacen,
        producto_id: producto,
        producto_nombre: 'Artículo sintético',
        imagen_archivo_id: null,
        sku: null,
        unidad: 'Pza',
        cantidad: '0.000',
        stock_minimo: null,
        bajo_minimo: false,
        negativa: false,
        pendiente: false,
      },
    ],
    total: 1,
    siguiente: null,
  };
  vi.spyOn(ExistenciasLocales.prototype, 'observar').mockImplementation((_q, recibir) => {
    recibir(pagina);
    return vi.fn();
  });
  vi.spyOn(IntencionInventario.prototype, 'leer').mockResolvedValue(pendiente ? intento : null);
  const guardar = vi
      .spyOn(IntencionInventario.prototype, 'preparar')
      .mockImplementation((comando) => Dexie.Promise.resolve({ clave, comando })),
    corregir = vi
      .spyOn(IntencionInventario.prototype, 'corregir')
      .mockImplementation((clave, comando) => Dexie.Promise.resolve({ clave, comando })),
    terminar = vi.spyOn(IntencionInventario.prototype, 'terminar').mockResolvedValue();
  let registrado = false;
  const request = vi.fn<(...args: unknown[]) => Observable<unknown>>((_m, ruta) => {
    if (ruta === '/inventario/comprobar')
      return registrado
        ? of(confirmacion)
        : throwError(() => new ApiError(404, 'NO_ENCONTRADO', 'No registrado.'));
    registrado = true;
    return of(movimiento);
  });
  const ambito = {
      contexto: {
        empresa_id: perfil.empresa.id,
        usuario_id: perfil.usuario.id,
        membresia_id: perfil.membresia.id,
      },
    },
    datos = {
      base: {
        meta: {},
        entidad: () => ({ get: async () => undefined }),
        comprobarContexto: async () => {},
        transaction: async (_modo: unknown, _tablas: unknown, f: () => Promise<unknown>) => f(),
      },
      actual: () => ambito,
      vigente: () => true,
    };
  TestBed.configureTestingModule({
    imports: [MovimientoFormularioPage],
    providers: [
      { provide: AccesoService, useValue: acceso },
      { provide: RedService, useValue: { enLinea: red } },
      { provide: ApiClient, useValue: { request } },
      { provide: DatosDispositivoService, useValue: { abrir: async () => datos } },
      { provide: SyncService, useValue: { sincronizarAhora: sync } },
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } },
      { provide: Router, useValue: { events: eventos } },
    ],
  }).overrideComponent(MovimientoFormularioPage, { set: { template: '' } });
  const f = TestBed.createComponent(MovimientoFormularioPage);
  f.detectChanges();
  await vi.waitFor(() => expect(f.componentInstance.cargando()).toBe(false));
  f.detectChanges();
  const c = f.componentInstance;
  if (!pendiente) {
    c.elegirProducto(producto);
    c.cambiar('cantidad', '0.001');
    c.cambiar('costo', '2.01');
    c.cambiar('motivo', 'Entrada sintética');
    f.detectChanges();
  }
  return {
    f,
    c,
    acceso,
    red,
    eventos,
    sync,
    request,
    guardar,
    corregir,
    terminar,
    intento,
    confirmacion,
    movimiento,
    datos,
  };
}
afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
});
it('persiste antes de enviar, comprueba la misma clave y solo solicita sync tras confirmar', async () => {
  const p = await preparar();
  await p.c.guardar();
  expect(p.guardar).toHaveBeenCalledTimes(1);
  expect(p.guardar.mock.invocationCallOrder[0]).toBeLessThan(
    p.request.mock.invocationCallOrder[0]!,
  );
  expect(p.request.mock.calls.map((c) => c[1])).toEqual([
    '/inventario/comprobar',
    '/inventario/entradas',
    '/inventario/comprobar',
  ]);
  for (const c of p.request.mock.calls)
    expect(c[3]).toMatchObject({ idempotencia: p.intento.clave });
  expect(p.terminar).toHaveBeenCalledWith(p.intento.clave);
  expect(p.c.aviso()).toBe('Movimiento registrado.');
  expect(p.sync).toHaveBeenCalledTimes(1);
});
it('un fallo de persistencia no envía ni afirma que conservó la captura', async () => {
  const p = await preparar();
  p.guardar.mockRejectedValueOnce(new Error('Sin espacio'));
  await p.c.guardar();
  expect(p.request).not.toHaveBeenCalled();
  expect(p.c.intento()).toBeNull();
  expect(p.c.error()).toContain('No se envió');
});
it('la validación conserva milésimas y rechaza cero o motivo vacío antes de preparar', async () => {
  const p = await preparar();
  p.c.cambiar('cantidad', '0');
  p.c.cambiar('motivo', '');
  await p.c.guardar();
  expect(p.guardar).not.toHaveBeenCalled();
  expect(p.c.errores()).toHaveProperty('cantidad');
  expect(p.c.errores()).toHaveProperty('motivo');
});
it('una intención recuperada se comprueba sin volver a crear el movimiento', async () => {
  const p = await preparar(true);
  p.request.mockReturnValue(of(p.confirmacion));
  await p.c.guardar();
  expect(p.request).toHaveBeenCalledTimes(1);
  expect(p.guardar).not.toHaveBeenCalled();
  expect(p.c.resultado()).toEqual(p.confirmacion);
});
it('corrige con la misma clave y muestra si había terminado la captura anterior', async () => {
  const p = await preparar(true);
  await p.c.comprobarRegistro(true);
  expect(p.c.editando()).toBe(true);
  p.c.cambiar('cantidad', '2.001');
  p.request.mockReturnValue(of({ ...p.confirmacion, captura_coincide: false }));
  await p.c.guardar();
  expect(p.corregir).toHaveBeenCalledWith(
    p.intento.clave,
    expect.objectContaining({ entrada: expect.objectContaining({ cantidad: '2.001' }) }),
  );
  expect(p.c.aviso()).toContain('captura anterior');
  expect(p.request.mock.calls.every((c) => c[1] === '/inventario/comprobar')).toBe(true);
});
it.each(['red', 'ruta', 'salir', 'sesion', 'destruir'] as const)(
  'una respuesta tardía al cambiar %s no retira la intención',
  async (caso) => {
    const p = await preparar(true),
      respuesta = new Subject<typeof p.confirmacion>();
    p.request.mockReturnValue(respuesta);
    const guardar = p.c.guardar();
    await vi.waitFor(() => expect(p.request).toHaveBeenCalled());
    if (caso === 'red') p.red.set(false);
    if (caso === 'ruta') p.eventos.next(new NavigationStart(2, '/clientes'));
    if (caso === 'salir') p.c.ionViewWillLeave();
    if (caso === 'sesion') p.acceso.limpiar();
    if (caso === 'destruir') p.f.destroy();
    respuesta.next(p.confirmacion);
    respuesta.complete();
    await guardar;
    expect(p.terminar).not.toHaveBeenCalled();
    expect(p.c.resultado()).toBeNull();
  },
);
it('sin escritura puede comprobar una intención, pero no enviarla', async () => {
  const p = await preparar(true),
    s = p.acceso.sesion()!;
  p.acceso.confirmar(s.perfil, { ...s.suscripcion, modo: 'lectura' });
  p.f.detectChanges();
  await vi.waitFor(() => expect(p.c.cargando()).toBe(false));
  p.f.detectChanges();
  p.request.mockReturnValue(of(p.confirmacion));
  await p.c.guardar();
  expect(p.request).not.toHaveBeenCalled();
  await p.c.comprobarRegistro();
  expect(p.request).toHaveBeenCalledTimes(1);
  expect(p.c.resultado()).toEqual(p.confirmacion);
});
it('otra membresía en la respuesta no confirma ni borra la captura', async () => {
  const p = await preparar(true);
  p.request.mockReturnValue(
    of({ ...p.confirmacion, movimiento: { ...p.movimiento, creado_por: crearId() } }),
  );
  await p.c.comprobarRegistro();
  expect(p.c.resultado()).toBeNull();
  expect(p.terminar).not.toHaveBeenCalled();
  expect(p.sync).not.toHaveBeenCalled();
});
it('el conteo envía cantidad final cero y deja al servidor calcular el delta', async () => {
  const p = await preparar();
  p.c.cambiarTipo('ajuste');
  p.c.cambiar('cantidad', '0');
  let registrado = false;
  const movimiento = { ...p.movimiento, tipo: 'ajuste' as const, cantidad: '-0.001' };
  p.request.mockImplementation((_metodo, ruta) => {
    if (ruta === '/inventario/comprobar')
      return registrado
        ? of({ movimiento, captura_coincide: true })
        : throwError(() => new ApiError(404, 'NO_ENCONTRADO', 'Sin registro.'));
    registrado = true;
    return of(movimiento);
  });
  await p.c.guardar();
  expect(p.c.confirmando()).toBe(true);
  expect(p.guardar).not.toHaveBeenCalled();
  expect(p.request).not.toHaveBeenCalled();
  await p.c.confirmarMovimiento();
  const llamada = p.request.mock.calls.find((c) => c[1] === '/inventario/ajustes');
  expect(llamada?.[3]).toMatchObject({ body: { cantidad_final: '0' } });
  expect(llamada?.[3]).not.toHaveProperty('body.cantidad');
  expect(llamada?.[3]).not.toHaveProperty('body.costo_unitario');
  expect(p.c.resultado()?.movimiento.cantidad).toBe('-0.001');
});
it('el reverso no prepara ni escribe hasta confirmar el motivo y la cantidad contraria', async () => {
  const p = await preparar(),
    original = { ...p.movimiento, existencia_resultante: '0.001' },
    reverso = {
      ...p.movimiento,
      id: crearId(),
      tipo: 'ajuste' as const,
      cantidad: '-0.001',
      revierte_a: p.movimiento.id,
    };
  let registrado = false;
  p.request.mockImplementation((_metodo, ruta) => {
    if (typeof ruta === 'string' && ruta.startsWith('/inventario/movimientos/'))
      return of(original);
    if (ruta === '/inventario/comprobar')
      return registrado
        ? of({ movimiento: reverso, captura_coincide: true })
        : throwError(() => new ApiError(404, 'NO_ENCONTRADO', 'Sin registro.'));
    registrado = true;
    return of(reverso);
  });
  p.c.tipo.set('reverso');
  p.c.originalId.set(original.id);
  p.f.detectChanges();
  await vi.waitFor(() => expect(p.c.original()?.id).toBe(original.id));
  await p.c.guardar();
  expect(p.c.confirmando()).toBe(true);
  expect(p.guardar).not.toHaveBeenCalled();
  expect(p.request.mock.calls.every((c) => c[0] === 'GET')).toBe(true);
  expect(p.c.contraria('0.001')).toBe('-0.001');
  expect(p.c.contraria('-0.001')).toBe('0.001');
  await p.c.confirmarMovimiento();
  expect(p.request.mock.calls.find((c) => c[1] === '/inventario/reversos')?.[3]).toMatchObject({
    body: { movimiento_id: original.id, motivo: 'Entrada sintética' },
  });
  expect(p.c.resultado()?.movimiento.revierte_a).toBe(original.id);
  expect(p.c.original()?.cantidad).toBe('0.001');
});
it('un movimiento de venta nunca se ofrece como captura manual de reverso', async () => {
  const p = await preparar(),
    original = {
      ...p.movimiento,
      ref_tipo: 'nota_venta',
      ref_id: crearId(),
      existencia_resultante: '0.001',
    };
  p.request.mockReturnValue(of(original));
  p.c.tipo.set('reverso');
  p.c.originalId.set(original.id);
  p.f.detectChanges();
  await vi.waitFor(() => expect(p.c.originalEsVenta()).toBe(true));
  await p.c.guardar();
  expect(p.c.confirmando()).toBe(false);
  expect(p.guardar).not.toHaveBeenCalled();
  expect(p.c.error()).toContain('venta');
  expect(p.request.mock.calls.every((c) => c[0] === 'GET')).toBe(true);
});
