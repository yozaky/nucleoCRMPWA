import { Decimal } from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { calcularPartida, calcularTotales, type PartidaEntrada } from './dinero.js';

const partidaBase: PartidaEntrada = {
  cantidad: '1',
  precio_unitario: '100',
  descuento_pct: '0',
  tasa_impuesto: '0.16',
  precio_incluye_iva: false,
};

describe('calcularPartida', () => {
  it.each([
    ['0.16', false, '100.00', '16.00', '116.00'],
    ['0.08', false, '100.00', '8.00', '108.00'],
    ['0', false, '100.00', '0.00', '100.00'],
    ['0', true, '100.00', '0.00', '100.00'],
  ])('calcula tasa %s con exención %s', (tasa, exento, importe, impuesto, total) => {
    expect(calcularPartida({ ...partidaBase, tasa_impuesto: tasa, exento })).toMatchObject({
      importe,
      impuesto_monto: impuesto,
      total_partida: total,
      descuento_monto: '0.00',
      exento,
    });
  });

  it.each([
    ['116', '0.16', '100.00', '16.00'],
    ['108', '0.08', '100.00', '8.00'],
    ['100', '0', '100.00', '0.00'],
    ['0.03', '0.16', '0.03', '0.00'],
    ['0.04', '0.16', '0.03', '0.01'],
  ])('desglosa IVA incluido en %s a tasa %s', (precio, tasa, importe, impuesto) => {
    const resultado = calcularPartida({
      ...partidaBase,
      precio_unitario: precio,
      tasa_impuesto: tasa,
      precio_incluye_iva: true,
    });
    expect(resultado.importe).toBe(importe);
    expect(resultado.impuesto_monto).toBe(impuesto);
    expect(resultado.total_partida).toBe(new Decimal(precio).toFixed(2));
  });

  it('redondea half-up el monto y el descuento por separado', () => {
    expect(
      calcularPartida({ ...partidaBase, precio_unitario: '0.01', descuento_pct: '50' }),
    ).toMatchObject({
      importe: '0.01',
      impuesto_monto: '0.00',
      total_partida: '0.01',
      descuento_monto: '0.01',
    });
  });

  it('redondea half-up el IVA sobre el importe redondeado', () => {
    expect(
      calcularPartida({ ...partidaBase, cantidad: '0.5', precio_unitario: '0.13' }),
    ).toMatchObject({ importe: '0.07', impuesto_monto: '0.01', total_partida: '0.08' });
  });

  it('aplica descuento antes de extraer el IVA incluido', () => {
    expect(
      calcularPartida({
        ...partidaBase,
        cantidad: '2',
        precio_unitario: '116',
        precio_incluye_iva: true,
        descuento_pct: '10',
      }),
    ).toMatchObject({
      importe: '180.00',
      impuesto_monto: '28.80',
      total_partida: '208.80',
      descuento_monto: '23.20',
    });
  });

  it('admite cantidades fraccionarias, descuento completo y precio cero', () => {
    expect(
      calcularPartida({ ...partidaBase, cantidad: '0.001', precio_unitario: '5' }).importe,
    ).toBe('0.01');
    expect(calcularPartida({ ...partidaBase, descuento_pct: '100' })).toMatchObject({
      importe: '0.00',
      impuesto_monto: '0.00',
      total_partida: '0.00',
      descuento_monto: '100.00',
    });
    expect(calcularPartida({ ...partidaBase, precio_unitario: '0' }).total_partida).toBe('0.00');
  });

  it('no muta la entrada ni la configuración global de Decimal', () => {
    const original = Object.freeze({ ...partidaBase });
    const precision = Decimal.precision;
    const redondeo = Decimal.rounding;
    calcularPartida(original);
    expect(original).toEqual(partidaBase);
    expect(Decimal.precision).toBe(precision);
    expect(Decimal.rounding).toBe(redondeo);
  });

  it('admite los valores máximos de los campos cuando el resultado cabe', () => {
    expect(
      calcularPartida({ ...partidaBase, precio_unitario: '999999999999.99', tasa_impuesto: '0' })
        .total_partida,
    ).toBe('999999999999.99');
    expect(
      calcularPartida({
        ...partidaBase,
        cantidad: '99999999999.999',
        precio_unitario: '0.01',
        tasa_impuesto: '0',
      }).total_partida,
    ).toBe('1000000000.00');
  });

  it.each([
    ['cantidad', '0'],
    ['cantidad', '-1'],
    ['cantidad', '0.0001'],
    ['cantidad', '100000000000'],
    ['precio_unitario', '-0.01'],
    ['precio_unitario', '0.001'],
    ['precio_unitario', '1000000000000'],
    ['precio_unitario', '1e2'],
    ['precio_unitario', 'NaN'],
    ['precio_unitario', 'Infinity'],
    ['precio_unitario', '0xff'],
    ['precio_unitario', '1,000.00'],
    ['precio_unitario', ' 1'],
    ['precio_unitario', '01'],
    ['precio_unitario', ''],
    ['descuento_pct', '-1'],
    ['descuento_pct', '100.0001'],
    ['descuento_pct', '1.00001'],
    ['tasa_impuesto', '16'],
    ['tasa_impuesto', '0.08001'],
    ['tasa_impuesto', '100'],
  ])('rechaza %s inválido: %s', (campo, valor) => {
    expect(() => calcularPartida({ ...partidaBase, [campo]: valor })).toThrow(RangeError);
  });

  it('rechaza números y booleanos falsos recibidos de JSON sin validar', () => {
    const invalidas: unknown[] = [
      { ...partidaBase, cantidad: 1 },
      { ...partidaBase, precio_unitario: 100 },
      { ...partidaBase, descuento_pct: 0 },
      { ...partidaBase, tasa_impuesto: 0 },
      { ...partidaBase, precio_incluye_iva: 'false' },
      { ...partidaBase, exento: 'false' },
      { ...partidaBase, cantidad: null },
      null,
    ];
    for (const invalida of invalidas)
      expect(() => calcularPartida(invalida as PartidaEntrada)).toThrow();
  });

  it('rechaza exención con IVA y desbordamientos de resultados', () => {
    expect(() => calcularPartida({ ...partidaBase, exento: true })).toThrow(/exenta/);
    expect(() => calcularPartida({ ...partidaBase, precio_unitario: '999999999999.99' })).toThrow(
      /NUMERIC/,
    );
    expect(() =>
      calcularPartida({
        ...partidaBase,
        cantidad: '2',
        precio_unitario: '999999999999.99',
        tasa_impuesto: '0',
      }),
    ).toThrow(/NUMERIC/);
    expect(() =>
      calcularPartida({
        ...partidaBase,
        cantidad: '2',
        precio_unitario: '999999999999.99',
        descuento_pct: '100',
      }),
    ).toThrow(/descuento_monto/);
  });
});

describe('calcularTotales', () => {
  it('devuelve cero para un documento sin partidas', () => {
    expect(calcularTotales([])).toEqual({
      subtotal: '0.00',
      impuestos_total: '0.00',
      total: '0.00',
      descuento_total: '0.00',
    });
  });

  it('suma tasas mixtas y conserva los redondeos de cada partida', () => {
    expect(
      calcularTotales([
        partidaBase,
        { ...partidaBase, tasa_impuesto: '0.08' },
        { ...partidaBase, tasa_impuesto: '0' },
        { ...partidaBase, tasa_impuesto: '0', exento: true },
        { ...partidaBase, precio_unitario: '116', precio_incluye_iva: true, descuento_pct: '10' },
      ]),
    ).toEqual({
      subtotal: '490.00',
      impuestos_total: '38.40',
      total: '528.40',
      descuento_total: '11.60',
    });
    expect(
      calcularTotales(
        Array.from({ length: 3 }, () => ({ ...partidaBase, precio_unitario: '0.03' })),
      ),
    ).toEqual({
      subtotal: '0.09',
      impuestos_total: '0.00',
      total: '0.09',
      descuento_total: '0.00',
    });
  });

  it('recalcula importes aunque le entreguen totales manipulados', () => {
    const manipulada = {
      ...partidaBase,
      importe: '0.00',
      impuesto_monto: '0.00',
      total_partida: '0.00',
      descuento_monto: '100.00',
    };
    expect(calcularTotales([manipulada])).toEqual({
      subtotal: '100.00',
      impuestos_total: '16.00',
      total: '116.00',
      descuento_total: '0.00',
    });
  });

  it('rechaza acumulados que no caben en NUMERIC(14,2)', () => {
    const maxima = { ...partidaBase, precio_unitario: '999999999999.99', tasa_impuesto: '0' };
    expect(() => calcularTotales([maxima, { ...maxima, precio_unitario: '0.01' }])).toThrow(
      /NUMERIC/,
    );
    expect(() =>
      calcularTotales([
        { ...maxima, descuento_pct: '100' },
        { ...maxima, descuento_pct: '100' },
      ]),
    ).toThrow(/descuento_total/);
  });
});
