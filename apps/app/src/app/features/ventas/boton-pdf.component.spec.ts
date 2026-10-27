import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationStart, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { afterEach, expect, it, vi } from 'vitest';
import { AccesoService } from '../../core/acceso.service.js';
import { RedService } from '../../core/red.service.js';
import { crearAccesoDiseno } from '../../dev/acceso-diseno.js';
import { BotonPdfComponent } from './boton-pdf.component.js';
import type { ArchivoPdf } from './archivo-pdf.js';
async function preparar() {
  const acceso = crearAccesoDiseno(),
    enLinea = signal(true),
    events = new Subject<NavigationStart>();
  TestBed.configureTestingModule({
    imports: [BotonPdfComponent],
    providers: [
      { provide: AccesoService, useValue: acceso },
      { provide: RedService, useValue: { enLinea } },
      { provide: Router, useValue: { events } },
    ],
  });
  TestBed.overrideComponent(BotonPdfComponent, { set: { template: '', imports: [] } });
  await TestBed.compileComponents();
  const fixture = TestBed.createComponent(BotonPdfComponent),
    c = fixture.componentInstance;
  fixture.componentRef.setInput('referencia', 'captura:1');
  fixture.componentRef.setInput('cargar', vi.fn());
  fixture.detectChanges();
  return { fixture, c, acceso, enLinea, events };
}
afterEach(() => TestBed.resetTestingModule());
const archivo: ArchivoPdf = {
  contenido: new Blob(['%PDF-1.7\n%%EOF'], { type: 'application/pdf' }),
  nombre: 'borrador.pdf',
};
it('privacidad permite exportar sin módulo de ventas y perder exportación retira el archivo', async () => {
  const p = await preparar(),
    s = p.acceso.sesion()!;
  p.acceso.confirmar(s.perfil, { ...s.suscripcion, capacidades: ['crm'] });
  p.fixture.componentRef.setInput('ambito', 'privacidad');
  p.fixture.componentRef.setInput('cargar', vi.fn().mockResolvedValue(archivo));
  p.fixture.detectChanges();
  expect(p.c.disponible()).toBe(true);
  await p.c.abrir();
  expect(p.c.archivo()).toBe(archivo);
  p.acceso.confirmar(
    { ...s.perfil, permisos: s.perfil.permisos.filter((p) => p.clave !== 'datos.exportar') },
    { ...s.suscripcion, capacidades: ['crm'] },
  );
  p.fixture.detectChanges();
  expect(p.c.disponible()).toBe(false);
  expect(p.c.archivo()).toBeNull();
});
it('la generación local puede ejecutarse sin red, la descarga REST espera conexión', async () => {
  const p = await preparar(),
    cargar = vi.fn().mockResolvedValue(archivo);
  p.fixture.componentRef.setInput('cargar', cargar);
  p.enLinea.set(false);
  await p.c.abrir();
  expect(cargar).not.toHaveBeenCalled();
  p.fixture.componentRef.setInput('local', true);
  p.fixture.detectChanges();
  await p.c.abrir();
  expect(p.c.archivo()).toBe(archivo);
});
it('una navegación descarta el archivo que todavía se está generando', async () => {
  const p = await preparar();
  let completar: ((archivo: ArchivoPdf) => void) | undefined;
  p.fixture.componentRef.setInput(
    'cargar',
    () =>
      new Promise<ArchivoPdf>((r) => {
        completar = r;
      }),
  );
  const espera = p.c.abrir();
  p.events.next(new NavigationStart(1, '/ventas'));
  completar?.(archivo);
  await espera;
  expect(p.c.archivo()).toBeNull();
  expect(p.c.cargando()).toBe(false);
});
it('perder la capacidad limpia el archivo y bloquea nuevas generaciones', async () => {
  const p = await preparar(),
    cargar = vi.fn().mockResolvedValue(archivo);
  p.fixture.componentRef.setInput('cargar', cargar);
  await p.c.abrir();
  const s = p.acceso.sesion()!;
  p.acceso.confirmar(s.perfil, {
    ...s.suscripcion,
    capacidades: s.suscripcion.capacidades.filter((c) => c !== 'cotizacion_pdf'),
  });
  p.fixture.detectChanges();
  expect(p.c.archivo()).toBeNull();
  await p.c.abrir();
  expect(cargar).toHaveBeenCalledTimes(1);
});
