import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { Router, TitleStrategy, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TituloInterfazStrategy } from './titulo-interfaz.strategy.js';

@Component({ template: '<h1>Página de prueba</h1>' })
class PaginaPrueba {}

beforeEach(() => {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'oportunidades', component: PaginaPrueba, title: 'Oportunidades | Núcleo' },
        { path: 'clientes', component: PaginaPrueba, title: 'Clientes | Núcleo' },
        { path: 'panel', component: PaginaPrueba, title: 'Panel | Núcleo' },
        {
          path: 'ajustes/bitacora',
          component: PaginaPrueba,
          title: 'Bitácora del negocio | Núcleo',
        },
        { path: 'sin-titulo', component: PaginaPrueba },
      ]),
      { provide: TitleStrategy, useClass: TituloInterfazStrategy },
    ],
  });
});
afterEach(() => TestBed.resetTestingModule());

describe('títulos visibles sin renombrar rutas', () => {
  it('presenta Posibles ventas y conserva la URL de oportunidades', async () => {
    await RouterTestingHarness.create('/oportunidades');
    expect(TestBed.inject(Router).url).toBe('/oportunidades');
    expect(TestBed.inject(Title).getTitle()).toBe('Posibles ventas | Núcleo');
  });

  it('conserva los títulos de otras pantallas', async () => {
    await RouterTestingHarness.create('/clientes');
    expect(TestBed.inject(Title).getTitle()).toBe('Clientes | Núcleo');
  });

  it('presenta Resumen y conserva la URL de panel', async () => {
    await RouterTestingHarness.create('/panel');
    expect(TestBed.inject(Router).url).toBe('/panel');
    expect(TestBed.inject(Title).getTitle()).toBe('Resumen | Núcleo');
  });

  it('no borra el título al entrar en una ruta sin metadatos', async () => {
    TestBed.inject(Title).setTitle('Título de referencia');
    await RouterTestingHarness.create('/sin-titulo');
    expect(TestBed.inject(Title).getTitle()).toBe('Título de referencia');
  });

  it('presenta Historial de movimientos sin cambiar el enlace de bitácora', async () => {
    await RouterTestingHarness.create('/ajustes/bitacora');
    expect(TestBed.inject(Router).url).toBe('/ajustes/bitacora');
    expect(TestBed.inject(Title).getTitle()).toBe('Historial de movimientos | Núcleo');
  });
});
