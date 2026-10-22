import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { of, Subject } from 'rxjs';
import { cotizacionesListaSchema } from 'shared';
import { ApiClient } from '../../core/api-client.js';
import { AccesoService } from '../../core/acceso.service.js';
import { RedService } from '../../core/red.service.js';
import { crearAccesoDiseno } from '../../dev/acceso-diseno.js';
import { ClienteCotizaciones } from './cliente-cotizaciones.js';
const vacia = { datos: [], siguiente_cursor: null };
function preparar(local = false) {
  const acceso = crearAccesoDiseno(),
    enLinea = signal(true),
    request = vi.fn(() => of(vacia));
  const original = acceso.sesion()!;
  if (local)
    acceso.confirmarLocal({
      ...original.perfil,
      capacidades: original.suscripcion.capacidades,
      modo: 'escritura',
      verificada_en: new Date().toISOString(),
    });
  TestBed.configureTestingModule({
    providers: [
      ClienteCotizaciones,
      { provide: AccesoService, useValue: acceso },
      { provide: ApiClient, useValue: { request } },
      { provide: RedService, useValue: { enLinea } },
    ],
  });
  return { acceso, original, enLinea, request, cliente: TestBed.inject(ClienteCotizaciones) };
}
afterEach(() => TestBed.resetTestingModule());
it('una página restaurada bloquea HTTP hasta autenticar la misma identidad y después permite continuar', async () => {
  const p = preparar(true);
  await expect(p.cliente.listar()).rejects.toMatchObject({ code: 'NO_AUTENTICADO' });
  expect(p.request).not.toHaveBeenCalled();
  p.acceso.confirmar(p.original.perfil, p.original.suscripcion);
  await expect(p.cliente.listar()).resolves.toEqual(vacia);
});
it('serializa el límite numérico antes de validar la consulta HTTP', async () => {
  const p = preparar();
  await expect(p.cliente.listar({ limit: 50, q: ' Papelería ' })).resolves.toEqual(vacia);
  expect(p.request).toHaveBeenCalledWith('GET', '/cotizaciones', cotizacionesListaSchema, {
    params: { limit: '50', q: 'Papelería' },
    silenciosa: true,
  });
});
it('los filtros inválidos rechazan la promesa sin lanzar dentro del render ni llamar al API', async () => {
  const p = preparar();
  const respuesta = p.cliente.listar({ limit: 51 });
  await expect(respuesta).rejects.toMatchObject({ status: 400, code: 'VALIDACION' });
  expect(p.request).not.toHaveBeenCalled();
});
it('rechaza consulta sin red o con sesión cerrada antes de transferir', async () => {
  const p = preparar();
  p.enLinea.set(false);
  await expect(p.cliente.listar()).rejects.toMatchObject({ code: 'SIN_CONEXION' });
  p.enLinea.set(true);
  p.acceso.limpiar();
  await expect(p.cliente.listar()).rejects.toMatchObject({ code: 'NO_AUTENTICADO' });
  expect(p.request).not.toHaveBeenCalled();
});
it('descarta una respuesta que llega después de cerrar la sesión', async () => {
  const p = preparar(),
    respuesta = new Subject<typeof vacia>();
  p.request.mockReturnValue(respuesta);
  const pendiente = p.cliente.listar();
  p.acceso.limpiar();
  respuesta.next(vacia);
  respuesta.complete();
  await expect(pendiente).rejects.toMatchObject({ code: 'NO_AUTENTICADO' });
});
it('rechaza un enlace con id inválido como promesa y no consulta otro recurso', async () => {
  const p = preparar();
  await expect(p.cliente.consultar('id-invalido')).rejects.toBeDefined();
  expect(p.request).not.toHaveBeenCalled();
});
