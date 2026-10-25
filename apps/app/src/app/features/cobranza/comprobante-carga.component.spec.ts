import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of, Subject, type Observable } from 'rxjs';
import { afterEach, expect, it, vi } from 'vitest';
import { ComprobanteCargaComponent } from './comprobante-carga.component.js';
import { crearAccesoDiseno } from '../../dev/acceso-diseno.js';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { RedService } from '../../core/red.service.js';
function preparar() {
  const acceso = crearAccesoDiseno(),
    red = signal(true),
    request = vi.fn<(...args: unknown[]) => Observable<unknown>>(() =>
      of({
        id: 'archivo',
        empresa_id: acceso.sesion()!.perfil.empresa.id,
        subido_por: acceso.sesion()!.perfil.membresia.id,
      }),
    );
  TestBed.configureTestingModule({
    imports: [ComprobanteCargaComponent],
    providers: [
      { provide: AccesoService, useValue: acceso },
      { provide: RedService, useValue: { enLinea: red } },
      { provide: ApiClient, useValue: { request } },
    ],
  }).overrideComponent(ComprobanteCargaComponent, { set: { template: '' } });
  const f = TestBed.createComponent(ComprobanteCargaComponent);
  f.componentRef.setInput('clienteId', 'cliente');
  f.detectChanges();
  const cambio = vi.fn();
  f.componentInstance.cambio.subscribe(cambio);
  return { f, c: f.componentInstance, acceso, red, request, cambio };
}
afterEach(() => TestBed.resetTestingModule());
it('sube multipart y comunica únicamente el archivo de la sesión vigente', async () => {
  const p = preparar();
  await p.c.subir(new File(['sintético'], 'archivo.pdf'));
  expect(p.request.mock.lastCall?.[3]).toMatchObject({ body: expect.any(FormData) });
  expect(p.cambio).toHaveBeenCalledWith('archivo');
});
it('rechaza exceso y falta de conexión antes de subir', async () => {
  const p = preparar();
  await p.c.subir(new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'grande.pdf'));
  expect(p.c.error()).toContain('5 MiB');
  p.red.set(false);
  await p.c.subir(new File(['sintético'], 'archivo.pdf'));
  expect(p.request).not.toHaveBeenCalled();
});
it.each(['cliente', 'sesion', 'red', 'destruir'] as const)(
  'descarta una subida tardía al cambiar %s',
  async (caso) => {
    const p = preparar(),
      s = new Subject<unknown>();
    p.request.mockReturnValueOnce(s);
    const tarea = p.c.subir(new File(['sintético'], 'archivo.pdf'));
    if (caso === 'cliente') p.f.componentRef.setInput('clienteId', 'otro');
    if (caso === 'sesion') p.acceso.limpiar();
    if (caso === 'red') p.red.set(false);
    if (caso === 'destruir') p.f.destroy();
    s.next({ id: 'archivo', empresa_id: 'otra', subido_por: 'otro' });
    s.complete();
    await tarea;
    expect(p.cambio).not.toHaveBeenCalled();
  },
);
