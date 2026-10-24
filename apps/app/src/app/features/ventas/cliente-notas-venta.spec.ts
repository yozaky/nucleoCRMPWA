import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { of, Subject, throwError } from 'rxjs';
import { notasVentaListaSchema, notaVentaDetalleSchema } from 'shared';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { AccesoService } from '../../core/acceso.service.js';
import { RedService } from '../../core/red.service.js';
import { crearAccesoDiseno } from '../../dev/acceso-diseno.js';
import { ClienteNotasVenta } from './cliente-notas-venta.js';
const vacia = { datos: [], siguiente_cursor: null },
  id = '019a0000-0000-7000-8000-000000000001';
function preparar() {
  const acceso = crearAccesoDiseno(),
    enLinea = signal(true),
    request = vi.fn(() => of(vacia));
  TestBed.configureTestingModule({
    providers: [
      ClienteNotasVenta,
      { provide: AccesoService, useValue: acceso },
      { provide: ApiClient, useValue: { request } },
      { provide: RedService, useValue: { enLinea } },
    ],
  });
  return { acceso, enLinea, request, cliente: TestBed.inject(ClienteNotasVenta) };
}
afterEach(() => TestBed.resetTestingModule());
it('un cliente creado con identidad restaurada exige reautenticar a la misma cuenta antes de transferir', async () => {
  const p = preparar(),
    s = p.acceso.sesion()!;
  p.acceso.confirmarLocal({
    ...s.perfil,
    capacidades: s.suscripcion.capacidades,
    modo: 'escritura',
    verificada_en: new Date().toISOString(),
  });
  const cliente = TestBed.runInInjectionContext(() => new ClienteNotasVenta());
  await expect(cliente.listar()).rejects.toMatchObject({ code: 'NO_AUTENTICADO' });
  expect(p.request).not.toHaveBeenCalled();
  p.acceso.confirmar(s.perfil, s.suscripcion);
  await cliente.listar();
  expect(p.request).toHaveBeenCalledTimes(1);
});
it('serializa filtros HTTP sin confundir limit numérico con entrada de consulta', async () => {
  const p = preparar();
  await p.cliente.listar({ limit: 50, q: ' NV- ' });
  expect(p.request).toHaveBeenCalledWith('GET', '/notas-venta', notasVentaListaSchema, {
    params: { limit: '50', q: 'NV-' },
    silenciosa: true,
  });
  await expect(p.cliente.listar({ limit: 51 })).rejects.toMatchObject({ code: 'VALIDACION' });
  expect(p.request).toHaveBeenCalledTimes(1);
});
it('Caja puede consultar y emitir sin permisos de cotización', async () => {
  const p = preparar(),
    s = p.acceso.sesion()!;
  p.acceso.confirmar(
    {
      ...s.perfil,
      membresia: { ...s.perfil.membresia, rol: 'caja_almacen' },
      permisos: s.perfil.permisos.filter(
        (p) => p.clave !== 'ventas.cotizar' && p.clave !== 'costos.ver',
      ),
    },
    s.suscripcion,
  );
  await p.cliente.listar();
  await p.cliente.emitir(id, 1, 'emision-sintetica');
  expect(p.request).toHaveBeenCalledTimes(2);
});
it('conserva versión y clave al repetir una emisión cuya respuesta se perdió', async () => {
  const p = preparar();
  p.request.mockImplementationOnce(() =>
    throwError(() => new ApiError(0, 'SIN_CONEXION', 'Respuesta perdida')),
  );
  await expect(p.cliente.emitir(id, 7, 'emision-sintetica')).rejects.toMatchObject({ status: 0 });
  await p.cliente.emitir(id, 7, 'emision-sintetica');
  for (const llamada of p.request.mock.calls)
    expect(llamada).toEqual([
      'POST',
      `/notas-venta/${id}/emitir`,
      notaVentaDetalleSchema,
      { body: { version: 7 }, idempotencia: 'emision-sintetica', silenciosa: true },
    ]);
});
it('rechaza claves e identificadores inválidos como promesas, sin enviar', async () => {
  const p = preparar();
  await expect(p.cliente.emitir(id, 1, 'clave inválida')).rejects.toBeDefined();
  await expect(p.cliente.consultar('otro')).rejects.toBeDefined();
  expect(p.request).not.toHaveBeenCalled();
});
it('descarta respuestas después de cambiar empresa o sesión', async () => {
  const p = preparar(),
    respuesta = new Subject<typeof vacia>();
  p.request.mockReturnValue(respuesta);
  const pendiente = p.cliente.listar();
  p.acceso.limpiar();
  respuesta.next(vacia);
  respuesta.complete();
  await expect(pendiente).rejects.toMatchObject({ code: 'NO_AUTENTICADO' });
});
it('sin conexión no intenta guardar ni consultar', async () => {
  const p = preparar();
  p.enLinea.set(false);
  await expect(p.cliente.listar()).rejects.toMatchObject({ code: 'SIN_CONEXION' });
  await expect(p.cliente.emitir(id, 1, 'clave')).rejects.toMatchObject({ code: 'SIN_CONEXION' });
  expect(p.request).not.toHaveBeenCalled();
});
