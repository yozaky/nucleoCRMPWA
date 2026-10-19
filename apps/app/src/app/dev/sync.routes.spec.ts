import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { AccesoService } from '../core/acceso.service.js';
import { crearAccesoDiseno } from './acceso-diseno.js';
import { rutasDesarrollo } from './dev.routes.js';

@Component({ template: '<p>Vista de prueba</p>' })
class VistaPrueba {}
afterEach(() => TestBed.resetTestingModule());

it.each(
  ['sync', 'relaciones'].flatMap((ruta) =>
    ['sin-sesion', 'consulta', 'escritura'].map((modo) => [ruta, modo] as const),
  ),
)('el arnés %s exige acceso real de escritura: %s', async (nombreRuta, modo) => {
  const acceso = crearAccesoDiseno();
  const datos = acceso.sesion();
  if (!datos) throw new Error('Faltan datos sintéticos.');
  if (modo === 'sin-sesion') acceso.limpiar();
  if (modo === 'consulta')
    acceso.confirmar(datos.perfil, { ...datos.suscripcion, modo: 'lectura' });
  const ruta = rutasDesarrollo.find((ruta) => ruta.path === `dev/${nombreRuta}`);
  if (!ruta) throw new Error('Falta la ruta de desarrollo.');
  const cargar = vi.fn(async () => VistaPrueba);
  TestBed.configureTestingModule({
    providers: [
      { provide: AccesoService, useValue: acceso },
      provideRouter([
        { ...ruta, loadComponent: cargar },
        { path: 'acceso', component: VistaPrueba },
        { path: 'sin-acceso', component: VistaPrueba },
      ]),
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(`/dev/${nombreRuta}`);
  expect(TestBed.inject(Router).url).toBe(
    modo === 'escritura'
      ? `/dev/${nombreRuta}`
      : modo === 'consulta'
        ? '/sin-acceso?motivo=suscripcion'
        : '/acceso',
  );
  expect(cargar).toHaveBeenCalledTimes(modo === 'escritura' ? 1 : 0);
});
