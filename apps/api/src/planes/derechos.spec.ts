import { describe, expect, it } from '@jest/globals';
import { aplicarAjustes, resolverVigencia } from './derechos.js';

const ahora = new Date('2026-10-16T18:00:00Z');
const antes = new Date('2026-10-15T18:00:00Z');
const despues = new Date('2026-10-17T18:00:00Z');
const base = { usuarios: 1, clientes: 30, productos: 30, archivos_mb: 50 };

describe('derechos calculados de los datos del plan', () => {
  it('conserva los valores recibidos sin asociarlos a una clave comercial', () => {
    expect(aplicarAjustes(['ventas', 'crm'], { ...base, clientes: 47 }, [])).toEqual({
      capacidades: ['crm', 'ventas'],
      limites: { ...base, clientes: 47 },
    });
  });

  it('activa y retira capacidades y conserva un orden estable sin duplicados', () => {
    expect(
      aplicarAjustes(['crm', 'crm'], base, [
        { tipo: 'capacidad', clave: 'crm', valor: 0 },
        { tipo: 'capacidad', clave: 'inventario', valor: 1 },
        { tipo: 'capacidad', clave: 'inventario', valor: 1 },
      ]).capacidades,
    ).toEqual(['inventario']);
  });

  it('el último ajuste sustituye el anterior, incluso al retirar una capacidad agregada', () => {
    expect(
      aplicarAjustes(['crm'], base, [
        { tipo: 'capacidad', clave: 'ventas', valor: 1 },
        { tipo: 'capacidad', clave: 'ventas', valor: 0 },
        { tipo: 'limite', clave: 'clientes', valor: 100 },
        { tipo: 'limite', clave: 'clientes', valor: 5 },
      ]),
    ).toEqual({ capacidades: ['crm'], limites: { ...base, clientes: 5 } });
  });

  it('distingue cero de ilimitado y permite volver a limitar un valor ilimitado', () => {
    const ilimitados = aplicarAjustes(['crm'], base, [
      { tipo: 'limite', clave: 'clientes', valor: null },
      { tipo: 'limite', clave: 'productos', valor: 0 },
    ]);
    expect(ilimitados.limites).toEqual({ ...base, clientes: null, productos: 0 });
    expect(
      aplicarAjustes([], ilimitados.limites, [{ tipo: 'limite', clave: 'clientes', valor: 4 }])
        .limites.clientes,
    ).toBe(4);
    expect(base.clientes).toBe(30);
  });

  it.each([
    { tipo: 'capacidad', clave: 'crm', valor: null },
    { tipo: 'capacidad', clave: 'crm', valor: 2 },
    { tipo: 'capacidad', clave: 'clientes', valor: 1 },
    { tipo: 'limite', clave: 'clientes', valor: -1 },
    { tipo: 'limite', clave: 'clientes', valor: 1.5 },
    { tipo: 'limite', clave: 'desconocido', valor: 50 },
  ])('rechaza un ajuste incoherente sin ampliar acceso: %j', (ajuste) => {
    expect(() => aplicarAjustes(['crm'], base, [ajuste])).toThrow();
  });
});

describe('vigencia de la suscripción por fecha', () => {
  it.each([
    ['activa', null, null, false, 'activa', 'escritura'],
    ['activa', despues, null, false, 'activa', 'escritura'],
    ['prueba', despues, null, false, 'prueba', 'escritura'],
    ['prueba', null, null, false, 'vencida', 'lectura'],
    ['prueba', antes, despues, false, 'en_gracia', 'escritura'],
    ['activa', ahora, despues, false, 'en_gracia', 'escritura'],
    ['activa', antes, ahora, false, 'vencida', 'lectura'],
    ['activa', antes, null, false, 'vencida', 'lectura'],
    ['en_gracia', antes, despues, false, 'en_gracia', 'escritura'],
    ['en_gracia', antes, ahora, false, 'vencida', 'lectura'],
    ['en_gracia', antes, null, false, 'vencida', 'lectura'],
    ['activa', antes, despues, true, 'cancelada', 'exportacion'],
    ['activa', despues, null, true, 'activa', 'escritura'],
    ['vencida', despues, despues, false, 'vencida', 'lectura'],
    ['cancelada', despues, despues, false, 'cancelada', 'exportacion'],
  ] as const)(
    '%s con fin=%s, gracia=%s y cancelar=%s deriva %s (%s)',
    (estado, fin, gracia, cancelar, efectivo, modo) => {
      expect(
        resolverVigencia(
          { estado, periodo_actual_fin: fin, gracia_hasta: gracia, cancelar_al_final: cancelar },
          ahora,
        ),
      ).toEqual({ estado_efectivo: efectivo, modo });
    },
  );
});
