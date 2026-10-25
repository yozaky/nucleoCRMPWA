import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { afterEach, expect, it } from 'vitest';
import { AccesoService } from '../../core/acceso.service.js';
import { EstadoSyncService } from '../../core/estado-sync.service.js';
import { crearAccesoDiseno } from '../../dev/acceso-diseno.js';
import { InicioPage } from './inicio.page.js';

afterEach(() => TestBed.resetTestingModule());
function preparar() {
  const acceso = crearAccesoDiseno();
  TestBed.configureTestingModule({
    providers: [
      { provide: AccesoService, useValue: acceso },
      { provide: EstadoSyncService, useValue: { mensaje: signal('Sincronización al día.') } },
    ],
  });
  return { acceso, pagina: TestBed.runInInjectionContext(() => new InicioPage()) };
}
it('Gratis ofrece Clientes y Productos y excluye acciones de ventas sin capacidad', () => {
  const { acceso, pagina } = preparar(),
    s = acceso.sesion();
  if (!s) throw new Error('Falta la sesión sintética.');
  acceso.confirmar(s.perfil, { ...s.suscripcion, capacidades: ['crm'] });
  expect(pagina.secciones().map((d) => d.ruta)).toEqual(['clientes', 'productos']);
  expect(pagina.acciones().map((a) => a.titulo)).toEqual(['Agregar cliente']);
});
it('las acciones reaccionan al permiso y al modo de consulta', () => {
  const { acceso, pagina } = preparar(),
    s = acceso.sesion();
  if (!s) throw new Error('Falta la sesión sintética.');
  acceso.confirmar(
    { ...s.perfil, permisos: s.perfil.permisos.filter((p) => p.clave !== 'ventas.cotizar') },
    s.suscripcion,
  );
  expect(pagina.acciones().some((a) => a.titulo === 'Nueva cotización')).toBe(false);
  acceso.confirmar(s.perfil, { ...s.suscripcion, modo: 'lectura' });
  expect(pagina.acciones()).toEqual([]);
  expect(pagina.secciones().length).toBeGreaterThan(0);
  acceso.confirmar(s.perfil, { ...s.suscripcion, modo: 'exportacion' });
  expect(pagina.secciones()).toEqual([]);
});
it('la consulta local conserva enlaces autorizados sin publicar nombre ni acciones de escritura', () => {
  const { acceso, pagina } = preparar(),
    s = acceso.sesion();
  if (!s) throw new Error('Falta la sesión sintética.');
  acceso.confirmarLocal({
    usuario: { id: s.perfil.usuario.id },
    empresa: { id: s.perfil.empresa.id },
    membresia: s.perfil.membresia,
    permisos: s.perfil.permisos,
    capacidades: ['crm'],
    modo: 'escritura',
    verificada_en: new Date().toISOString(),
  });
  expect(pagina.empresa()).toBe('Tu negocio');
  expect(pagina.acciones()).toEqual([]);
  expect(pagina.secciones().map((d) => d.ruta)).toEqual(['clientes', 'productos']);
});
