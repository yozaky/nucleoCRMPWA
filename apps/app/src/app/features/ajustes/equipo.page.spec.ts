import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { afterEach, expect, it } from 'vitest';
import { usuarioMembresiaRespuestaSchema, usuariosListaRespuestaSchema } from 'shared';
import { Subject } from 'rxjs';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { RedService } from '../../core/red.service.js';
import { SessionService } from '../../core/session.service.js';
import { crearAccesoDiseno } from '../../dev/acceso-diseno.js';
import { cambiosMembresia, EquipoPage } from './equipo.page.js';

afterEach(() => TestBed.resetTestingModule());

const miembro = usuarioMembresiaRespuestaSchema.parse({
  id: '01970000-0000-7000-8000-000000000001',
  usuario: {
    id: '01970000-0000-7000-8000-000000000002',
    nombre: 'Vendedor sintético',
    correo: 'vendedor@ejemplo.invalid',
  },
  rol: 'vendedor',
  estado: 'activa',
  alcance_datos: 'propios',
  puede_cobrar: false,
  version: 7,
  desde: '2026-10-24T00:00:00.000Z',
  hasta: null,
});
it('un cambio de alcance conserva la versión y no vuelve a enviar rol o estado antiguos', () => {
  expect(cambiosMembresia(miembro, { ...miembro, alcance_datos: 'todos' })).toEqual({
    version: 7,
    alcance_datos: 'todos',
  });
  expect(cambiosMembresia(miembro, miembro)).toBeNull();
});
it('un cambio de rol retira la configuración exclusiva del vendedor', () => {
  expect(
    cambiosMembresia(miembro, { ...miembro, rol: 'caja_almacen', puede_cobrar: true }),
  ).toEqual({ version: 7, rol: 'caja_almacen' });
});
it('convertir un acceso a vendedor envía explícitamente su alcance y permiso de cobro', () => {
  expect(
    cambiosMembresia({ ...miembro, rol: 'caja_almacen', alcance_datos: 'todos' }, { ...miembro }),
  ).toEqual({ version: 7, rol: 'vendedor', alcance_datos: 'propios', puede_cobrar: false });
});

it('retira datos y propuestas al cerrar la sesión e ignora respuestas tardías', () => {
  const acceso = crearAccesoDiseno();
  const consulta = new Subject<ReturnType<typeof usuariosListaRespuestaSchema.parse>>();
  TestBed.configureTestingModule({
    providers: [
      { provide: AccesoService, useValue: acceso },
      { provide: ApiClient, useValue: { request: () => consulta } },
      { provide: RedService, useValue: { enLinea: signal(true) } },
      { provide: SessionService, useValue: {} },
      { provide: Router, useValue: {} },
    ],
  });
  const pagina = TestBed.runInInjectionContext(() => new EquipoPage());
  TestBed.tick();
  consulta.next({ datos: [miembro], siguiente_cursor: null });
  expect(pagina.filas()).toHaveLength(1);
  pagina.editar(miembro);
  pagina.busqueda = miembro.usuario.correo;
  expect(pagina.editor()).not.toBeNull();
  acceso.limpiar();
  TestBed.tick();
  consulta.next({ datos: [miembro], siguiente_cursor: null });
  expect(pagina.filas()).toEqual([]);
  expect(pagina.editor()).toBeNull();
  expect(pagina.busqueda).toBe('');
});
