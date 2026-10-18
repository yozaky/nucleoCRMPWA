import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, type Routes } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EmpresaSuscripcionRespuesta } from 'shared';
import { AccesoService, type LecturaSesionLocal, type PerfilSesion } from './acceso.service.js';
import { exigirAcceso } from './acceso.guard.js';

@Component({ template: '<h1>Página de prueba</h1>' })
class PaginaPrueba {}

function datos() {
  const perfil: PerfilSesion = {
    usuario: {
      id: '019a0000-0000-7000-8000-000000000001',
      nombre: 'Persona sintética',
      correo: 'persona@example.invalid',
      telefono: null,
      idioma: 'es-MX',
    },
    empresa: {
      id: '019a0000-0000-7000-8000-000000000002',
      nombre_comercial: 'Empresa sintética',
      zona_horaria: 'America/Mexico_City',
      moneda: 'MXN',
      permite_stock_negativo: false,
    },
    membresia: {
      id: '019a0000-0000-7000-8000-000000000003',
      rol: 'contador',
      alcance_datos: 'todos',
    },
    permisos: [{ clave: 'inventario.ver', alcance: 'todos' }],
  };
  const suscripcion: EmpresaSuscripcionRespuesta = {
    suscripcion: {
      id: '019a0000-0000-7000-8000-000000000004',
      empresa_id: perfil.empresa.id,
      estado: 'activa',
      periodicidad: 'mensual',
      inicio_en: '2026-10-01T00:00:00.000Z',
      periodo_actual_fin: '2026-11-01T00:00:00.000Z',
      gracia_hasta: null,
      cancelar_al_final: false,
    },
    estado_efectivo: 'activa',
    modo: 'escritura',
    plan: {
      id: '019a0000-0000-7000-8000-000000000005',
      clave: 'negocio',
      nombre: 'Negocio de prueba',
      precio_mensual_mxn: '0.00',
      precio_anual_mxn: '0.00',
    },
    capacidades: ['inventario'],
    limites: {
      usuarios: { usado: '1', maximo: null },
      clientes: { usado: '0', maximo: null },
      productos: { usado: '0', maximo: null },
      archivos_mb: { usado: '0', maximo: null },
    },
  };
  return { perfil, suscripcion };
}

afterEach(() => TestBed.resetTestingModule());

describe('acceso de la sesión', () => {
  it('distingue lectura local de sesión autenticada y no concede escritura', () => {
    const acceso = TestBed.inject(AccesoService);
    const { perfil, suscripcion } = datos();
    const lectura: LecturaSesionLocal = {
      usuario: { id: perfil.usuario.id },
      empresa: { id: perfil.empresa.id },
      membresia: perfil.membresia,
      permisos: perfil.permisos,
      capacidades: suscripcion.capacidades,
      modo: suscripcion.modo,
      verificada_en: new Date().toISOString(),
    };
    acceso.confirmarLocal(lectura);
    lectura.permisos.length = 0;
    expect(acceso.sesion()).toBeNull();
    expect(
      acceso.permite({ consulta: true, permiso: 'inventario.ver', capacidad: 'inventario' }),
    ).toBe(true);
    expect(acceso.permite({ escritura: true })).toBe(false);
    expect(acceso.permite({ permiso: 'usuarios.administrar' })).toBe(false);
    expect(acceso.permite({ capacidad: 'ventas' })).toBe(false);
    acceso.confirmar(datos().perfil, suscripcion);
    expect(acceso.local()).toBeNull();
    expect(acceso.permite({ escritura: true })).toBe(true);
    acceso.limpiar();
    expect(acceso.local()).toBeNull();
    expect(acceso.permite()).toBe(false);
  });
  it('empieza sin sesión y no deduce permisos del nombre del rol', () => {
    const acceso = TestBed.inject(AccesoService);
    expect(acceso.permite()).toBe(false);
    const { perfil, suscripcion } = datos();
    perfil.membresia.rol = 'dueno';
    acceso.confirmar(perfil, suscripcion);
    expect(acceso.permite({ permiso: 'inventario.ver', capacidad: 'inventario' })).toBe(true);
    expect(acceso.permite({ permiso: 'usuarios.administrar' })).toBe(false);
    expect(acceso.permite({ capacidad: 'ventas' })).toBe(false);
  });

  it('conserva una instantánea y borra permisos, empresa y capacidades al cerrar', () => {
    const acceso = TestBed.inject(AccesoService);
    const { perfil, suscripcion } = datos();
    acceso.confirmar(perfil, suscripcion);
    perfil.permisos.length = 0;
    suscripcion.capacidades.length = 0;
    expect(acceso.permite({ permiso: 'inventario.ver', capacidad: 'inventario' })).toBe(true);
    acceso.limpiar();
    expect(acceso.sesion()).toBeNull();
    expect(acceso.motivoDenegacion()).toBe('sesion');
  });

  it('descarta la sesión si las respuestas pertenecen a empresas distintas', () => {
    const acceso = TestBed.inject(AccesoService);
    const { perfil, suscripcion } = datos();
    acceso.confirmar(perfil, suscripcion);
    suscripcion.suscripcion.empresa_id = '019a0000-0000-7000-8000-000000000099';
    expect(() => acceso.confirmar(perfil, suscripcion)).toThrow('no corresponde');
    expect(acceso.permite()).toBe(false);
  });

  it('permite consultar al vencer el plan y reserva la exportación cuando se cancela', () => {
    const acceso = TestBed.inject(AccesoService);
    const { perfil, suscripcion } = datos();
    suscripcion.modo = 'lectura';
    acceso.confirmar(perfil, suscripcion);
    expect(acceso.permite({ consulta: true, permiso: 'inventario.ver' })).toBe(true);
    suscripcion.modo = 'exportacion';
    acceso.confirmar(perfil, suscripcion);
    expect(acceso.motivoDenegacion({ consulta: true })).toBe('suscripcion');
    expect(acceso.permite()).toBe(true);
  });
});

describe('guardia antes de la carga diferida', () => {
  it.each(['sesion', 'permiso', 'capacidad', 'suscripcion', 'permitido'] as const)(
    'resuelve %s antes de descargar un módulo',
    async (caso) => {
      const cargar = vi.fn(async (): Promise<Routes> => [{ path: '', component: PaginaPrueba }]);
      TestBed.configureTestingModule({
        providers: [
          provideRouter([
            { path: 'acceso', component: PaginaPrueba },
            { path: 'sin-acceso', component: PaginaPrueba },
            {
              path: 'inventario',
              canMatch: [
                exigirAcceso({
                  permiso: 'inventario.ver',
                  capacidad: 'inventario',
                  consulta: true,
                }),
              ],
              loadChildren: cargar,
            },
          ]),
        ],
      });
      const acceso = TestBed.inject(AccesoService);
      const { perfil, suscripcion } = datos();
      if (caso === 'permiso') perfil.permisos = [];
      if (caso === 'capacidad') suscripcion.capacidades = [];
      if (caso === 'suscripcion') suscripcion.modo = 'exportacion';
      if (caso !== 'sesion') acceso.confirmar(perfil, suscripcion);
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/inventario');
      const router = TestBed.inject(Router);
      if (caso === 'permitido') {
        expect(router.url).toBe('/inventario');
        expect(cargar).toHaveBeenCalledOnce();
        acceso.limpiar();
        await harness.navigateByUrl('/acceso');
        await harness.navigateByUrl('/inventario');
        expect(router.url).toBe('/acceso');
        expect(cargar).toHaveBeenCalledOnce();
      } else {
        expect(router.url).toBe(caso === 'sesion' ? '/acceso' : `/sin-acceso?motivo=${caso}`);
        expect(cargar).not.toHaveBeenCalled();
      }
    },
  );
});
