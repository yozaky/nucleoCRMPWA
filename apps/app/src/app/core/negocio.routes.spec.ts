import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, type Routes } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rutas } from '../app.routes.js';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { AccesoService } from './acceso.service.js';
import { rutasNegocio } from './negocio.routes.js';

@Component({ template: '<h1>Página de prueba</h1>' })
class PaginaPrueba {}

afterEach(() => TestBed.resetTestingModule());

describe('rutas empresariales', () => {
  it.each(['gratis', 'sin-permiso', 'lectura', 'escritura'] as const)(
    'protege importación %s antes de descargar su vista',
    async (caso) => {
      const acceso = crearAccesoDiseno(caso === 'gratis');
      const s = acceso.sesion();
      if (!s) throw new Error('Falta sesión sintética.');
      const perfil = structuredClone(s.perfil);
      const suscripcion = structuredClone(s.suscripcion);
      if (caso === 'sin-permiso')
        perfil.permisos = perfil.permisos.filter((p) => p.clave !== 'importar.ejecutar');
      if (caso === 'lectura') suscripcion.modo = 'lectura';
      acceso.confirmar(perfil, suscripcion);
      const cargar = vi.fn(async () => PaginaPrueba);
      const ruta = rutasNegocio.find((r) => r.path === 'importar');
      if (!ruta) throw new Error('Falta ruta de importación.');
      TestBed.configureTestingModule({
        providers: [
          { provide: AccesoService, useValue: acceso },
          provideRouter([
            { ...ruta, loadComponent: cargar },
            { path: 'sin-acceso', component: PaginaPrueba },
          ]),
        ],
      });
      const h = await RouterTestingHarness.create();
      await h.navigateByUrl('/importar');
      expect(cargar).toHaveBeenCalledTimes(caso === 'escritura' ? 1 : 0);
    },
  );
  it('el árbol real exige sesión antes de descargar layout y módulos', async () => {
    const cargar = vi.fn(async (): Promise<Routes> => [{ path: '**', component: PaginaPrueba }]);
    const layout = vi.fn(async () => PaginaPrueba);
    TestBed.configureTestingModule({
      providers: [
        provideRouter(
          rutas
            .filter((ruta) => ruta.path === '' || ruta.path === 'acceso')
            .map((ruta) =>
              ruta.path === ''
                ? { ...ruta, loadChildren: cargar, loadComponent: layout }
                : { path: 'acceso', component: PaginaPrueba },
            ),
        ),
      ],
    });
    const harness = await RouterTestingHarness.create();
    for (const ruta of [
      '/',
      '/inicio',
      '/clientes',
      '/productos',
      '/ventas',
      '/cobranza',
      '/inventario',
      '/ajustes',
      '/sincronizacion',
      '/mas',
      '/sin-acceso',
    ]) {
      await harness.navigateByUrl(ruta);
      expect(TestBed.inject(Router).url).toBe('/acceso');
    }
    expect(cargar).not.toHaveBeenCalled();
    expect(layout).not.toHaveBeenCalled();
  });

  it.each(['basico', 'sin-permiso', 'lectura', 'exportacion'] as const)(
    'aplica derechos %s a las rutas reales antes de cargar módulos',
    async (caso) => {
      const acceso = crearAccesoDiseno(caso === 'basico');
      const datos = acceso.sesion();
      if (!datos) throw new Error('Faltan los datos sintéticos.');
      const perfil = structuredClone(datos.perfil);
      const suscripcion = structuredClone(datos.suscripcion);
      if (caso === 'sin-permiso') perfil.permisos = [];
      if (caso === 'lectura') suscripcion.modo = 'lectura';
      if (caso === 'exportacion') suscripcion.modo = 'exportacion';
      acceso.confirmar(perfil, suscripcion);
      const cargas = new Map<string, ReturnType<typeof vi.fn>>();
      // Sustituir solo las vistas permite comprobar el router y sus guardias reales sin Ionic en jsdom.
      const rutasPrueba = rutasNegocio.map((ruta) => {
        if (ruta.loadChildren) {
          const cargar = vi.fn(async (): Promise<Routes> => [
            { path: '', component: PaginaPrueba },
          ]);
          cargas.set(ruta.path ?? '', cargar);
          return { ...ruta, loadChildren: cargar };
        }
        return ruta.loadComponent ? { ...ruta, loadComponent: async () => PaginaPrueba } : ruta;
      });
      TestBed.configureTestingModule({
        providers: [{ provide: AccesoService, useValue: acceso }, provideRouter(rutasPrueba)],
      });
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/inicio');
      expect(TestBed.inject(Router).url).toBe('/inicio');
      expect(cargas.get('inicio')).toHaveBeenCalledTimes(caso === 'lectura' ? 1 : 0);
      for (const ruta of ['ventas', 'inventario', 'cobranza', 'clientes', 'productos']) {
        await harness.navigateByUrl(`/${ruta}`);
        const permitido =
          caso === 'lectura' ||
          (caso === 'basico' && (ruta === 'clientes' || ruta === 'productos'));
        const motivo =
          caso === 'sin-permiso' ? 'permiso' : caso === 'exportacion' ? 'suscripcion' : 'capacidad';
        expect(TestBed.inject(Router).url).toBe(
          permitido ? `/${ruta}` : `/sin-acceso?motivo=${motivo}`,
        );
        if (cargas.has(ruta)) expect(cargas.get(ruta)).toHaveBeenCalledTimes(permitido ? 1 : 0);
      }
      await harness.navigateByUrl('/ajustes');
      expect(TestBed.inject(Router).url).toBe('/ajustes');
    },
  );
});
