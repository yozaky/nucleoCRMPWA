import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { afterEach, expect, it, vi } from 'vitest';
import { of, Subject } from 'rxjs';
import { ApiClient } from '../../core/api-client.js';
import { AccesoService } from '../../core/acceso.service.js';
import { RedService } from '../../core/red.service.js';
import { crearAccesoDiseno } from '../../dev/acceso-diseno.js';
import { ClienteNotasVenta } from './cliente-notas-venta.js';
const id = '019a0000-0000-7000-8000-000000000009';
function preparar() {
  const acceso = crearAccesoDiseno(),
    blob = vi.fn(() => of(new Blob(['%PDF-1.7\ncontenido\n%%EOF'], { type: 'application/pdf' })));
  TestBed.configureTestingModule({
    providers: [
      ClienteNotasVenta,
      { provide: AccesoService, useValue: acceso },
      { provide: RedService, useValue: { enLinea: signal(true) } },
      { provide: ApiClient, useValue: { blob } },
    ],
  });
  return { acceso, blob, cliente: TestBed.inject(ClienteNotasVenta) };
}
afterEach(() => TestBed.resetTestingModule());
it('descarga el binario autorizado con folio saneado', async () => {
  const p = preparar();
  await expect(p.cliente.pdf(id, 'NV-000042')).resolves.toMatchObject({
    nombre: 'NV-000042.pdf',
  });
  expect(p.blob).toHaveBeenCalledWith('/notas-venta/' + id + '/pdf');
});
it('descarta la respuesta al cambiar identidad durante la descarga', async () => {
  const p = preparar(),
    r = new Subject<Blob>();
  p.blob.mockReturnValue(r);
  const descarga = p.cliente.pdf(id, 'NV-42');
  p.acceso.limpiar();
  r.next(new Blob(['%PDF-1.7\n%%EOF'], { type: 'application/pdf' }));
  r.complete();
  await expect(descarga).rejects.toMatchObject({ code: 'NO_AUTENTICADO' });
});
it('rechaza id inválido sin transferir', async () => {
  const p = preparar();
  await expect(p.cliente.pdf('invalido', 'NV-42')).rejects.toBeDefined();
  expect(p.blob).not.toHaveBeenCalled();
});

it.each(['caja_almacen', 'contador'] as const)(
  'el rol %s puede descargar sin permisos de escritura',
  async (rol) => {
    const p = preparar(),
      s = p.acceso.sesion()!;
    p.acceso.confirmar(
      {
        ...s.perfil,
        membresia: { ...s.perfil.membresia, rol },
        permisos: s.perfil.permisos.filter(
          (p) => p.clave === 'ventas.ver' || p.clave === 'clientes.ver',
        ),
      },
      s.suscripcion,
    );
    await expect(p.cliente.pdf(id, 'NV-42')).resolves.toMatchObject({ nombre: 'NV-42.pdf' });
  },
);
it('sin capacidad de PDF rechaza antes de transferir', async () => {
  const p = preparar(),
    s = p.acceso.sesion()!;
  p.acceso.confirmar(s.perfil, {
    ...s.suscripcion,
    capacidades: s.suscripcion.capacidades.filter((c) => c !== 'cotizacion_pdf'),
  });
  await expect(p.cliente.pdf(id, 'NV-42')).rejects.toMatchObject({
    code: 'CAPACIDAD_NO_DISPONIBLE',
  });
  expect(p.blob).not.toHaveBeenCalled();
});
