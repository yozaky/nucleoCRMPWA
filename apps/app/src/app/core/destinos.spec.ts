import { describe, expect, it } from 'vitest';
import { DESTINOS, navegacionMovil } from './destinos.js';

describe('destinos móviles a partir del acceso autorizado', () => {
  it.each([0, 1, 2, 3, 4, 5])('muestra directamente %i destinos sin forzar Más', (cantidad) => {
    const destinos = DESTINOS.slice(0, cantidad);
    expect(navegacionMovil(destinos)).toEqual({ visibles: destinos, mas: false });
  });

  it('reserva la quinta posición para Más y mantiene la prioridad comercial', () => {
    const original = [...DESTINOS];
    const resultado = navegacionMovil(original);
    expect(resultado.mas).toBe(true);
    expect(resultado.visibles.map((d) => d.ruta)).toEqual([
      'inicio',
      'clientes',
      'ventas',
      'cobranza',
    ]);
    expect(original).toEqual(DESTINOS);
  });

  it('no agrega ventas cuando el acceso las ha excluido y conserva todos los destinos alcanzables', () => {
    const autorizados = DESTINOS.filter((d) => !['ventas', 'cobranza'].includes(d.ruta));
    const resultado = navegacionMovil(autorizados);
    expect(resultado.visibles).toHaveLength(4);
    expect(resultado.visibles.every((d) => autorizados.includes(d))).toBe(true);
    expect(resultado.visibles.some((d) => d.ruta === 'ventas')).toBe(false);
    const adicionales = autorizados.filter((d) => !resultado.visibles.includes(d));
    expect([...resultado.visibles, ...adicionales].map((d) => d.ruta).sort()).toEqual(
      autorizados.map((d) => d.ruta).sort(),
    );
  });

  it('mantiene Ajustes y guardado directos cuando caben cinco destinos', () => {
    const autorizados = DESTINOS.filter((d) =>
      ['inicio', 'clientes', 'notificaciones', 'sincronizacion', 'ajustes'].includes(d.ruta),
    );
    const resultado = navegacionMovil(autorizados);
    expect(resultado.mas).toBe(false);
    expect(resultado.visibles.some((d) => d.ruta === 'ajustes')).toBe(true);
    expect(resultado.visibles.some((d) => d.ruta === 'sincronizacion')).toBe(true);
  });
});
