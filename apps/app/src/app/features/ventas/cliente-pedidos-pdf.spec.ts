import { ClienteCotizaciones } from './cliente-cotizaciones.js';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { afterEach, expect, it, vi } from 'vitest';
import { of, Subject } from 'rxjs';
import { ApiClient } from '../../core/api-client.js';
import { AccesoService } from '../../core/acceso.service.js';
import { RedService } from '../../core/red.service.js';
import { crearAccesoDiseno } from '../../dev/acceso-diseno.js';
import { ClientePedidos } from './cliente-pedidos.js';
const id = '019a0000-0000-7000-8000-000000000009';
function preparar() {
  const acceso = crearAccesoDiseno(),
    blob = vi.fn(() => of(new Blob(['%PDF-1.7\ncontenido\n%%EOF'], { type: 'application/pdf' })));
  TestBed.configureTestingModule({
    providers: [
      ClientePedidos,
      ClienteCotizaciones,
      { provide: AccesoService, useValue: acceso },
      { provide: RedService, useValue: { enLinea: signal(true) } },
      { provide: ApiClient, useValue: { blob } },
    ],
  });
  return { acceso, blob, cliente: TestBed.inject(ClientePedidos) };
}
afterEach(() => TestBed.resetTestingModule());
it('descarga el binario autorizado con folio saneado', async () => {
  const p = preparar();
  await expect(p.cliente.pdf(id, 'PED-000042')).resolves.toMatchObject({
    nombre: 'PED-000042.pdf',
  });
  expect(p.blob).toHaveBeenCalledWith('/pedidos/' + id + '/pdf');
});
it('descarta la respuesta al cambiar identidad durante la descarga', async () => {
  const p = preparar(),
    r = new Subject<Blob>();
  p.blob.mockReturnValue(r);
  const descarga = p.cliente.pdf(id, 'PED-42');
  p.acceso.limpiar();
  r.next(new Blob(['%PDF-1.7\n%%EOF'], { type: 'application/pdf' }));
  r.complete();
  await expect(descarga).rejects.toMatchObject({ code: 'NO_AUTENTICADO' });
});
it('rechaza id inválido sin transferir', async () => {
  const p = preparar();
  await expect(p.cliente.pdf('invalido', 'PED-42')).rejects.toBeDefined();
  expect(p.blob).not.toHaveBeenCalled();
});

it('sin capacidad o con rol Caja rechaza antes de transferir', async () => {
  const p = preparar(),
    s = p.acceso.sesion()!;
  p.acceso.confirmar(s.perfil, {
    ...s.suscripcion,
    capacidades: s.suscripcion.capacidades.filter((c) => c !== 'cotizacion_pdf'),
  });
  await expect(p.cliente.pdf(id, 'PED-42')).rejects.toMatchObject({
    code: 'CAPACIDAD_NO_DISPONIBLE',
  });
  p.acceso.confirmar(
    { ...s.perfil, membresia: { ...s.perfil.membresia, rol: 'caja_almacen' } },
    s.suscripcion,
  );
  await expect(p.cliente.pdf(id, 'PED-42')).rejects.toMatchObject({ code: 'SIN_PERMISO' });
  expect(p.blob).not.toHaveBeenCalled();
});
