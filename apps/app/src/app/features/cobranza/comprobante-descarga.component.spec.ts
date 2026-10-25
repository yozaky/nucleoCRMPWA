import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Subject } from 'rxjs';
import { afterEach, expect, it, vi } from 'vitest';
import { ComprobanteDescargaComponent } from './comprobante-descarga.component.js';
import { crearAccesoDiseno } from '../../dev/acceso-diseno.js';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { RedService } from '../../core/red.service.js';
afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
});
it.each(['sesion', 'ruta', 'volver', 'archivo', 'red', 'destruir'] as const)(
  'no descarga bytes tardíos al cambiar %s',
  async (caso) => {
    const acceso = crearAccesoDiseno(),
      red = signal(true),
      respuesta = new Subject<Blob>(),
      blob = vi.fn(() => respuesta),
      crear = vi.spyOn(URL, 'createObjectURL');
    TestBed.configureTestingModule({
      imports: [ComprobanteDescargaComponent],
      providers: [
        { provide: AccesoService, useValue: acceso },
        { provide: RedService, useValue: { enLinea: red } },
        { provide: ApiClient, useValue: { blob } },
      ],
    }).overrideComponent(ComprobanteDescargaComponent, { set: { template: '' } });
    const f = TestBed.createComponent(ComprobanteDescargaComponent);
    f.componentRef.setInput('pagoId', 'pago');
    f.componentRef.setInput('archivoId', 'archivo');
    f.detectChanges();
    const p = f.componentInstance.descargar();
    if (caso === 'sesion') acceso.limpiar();
    if (caso === 'ruta') f.componentRef.setInput('activa', false);
    if (caso === 'volver') f.componentRef.setInput('visita', 2);
    if (caso === 'archivo') f.componentRef.setInput('archivoId', 'otro');
    if (caso === 'red') red.set(false);
    if (caso === 'destruir') f.destroy();
    respuesta.next(new Blob(['sintético'], { type: 'application/pdf' }));
    respuesta.complete();
    await p;
    expect(crear).not.toHaveBeenCalled();
  },
);
