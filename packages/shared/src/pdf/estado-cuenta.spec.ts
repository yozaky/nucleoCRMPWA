import { describe, it, expect } from 'vitest';
import { crearId, formatearImporteAgregado } from '../formatos.js';
import { plantillaEstadoCuentaPdf, estadoCuentaPdfEntradaSchema } from './estado-cuenta.js';
const datos = () => ({
  empresa: 'Empresa sintética',
  cuenta: {
    cliente: { id: crearId(), nombre: 'Cliente sintético', telefono: null, saldo: '-0.01' },
    alcance: 'todos' as const,
    fecha_corte: '2026-10-24',
    zona_horaria: 'America/Mexico_City',
    periodo: { fecha_desde: null, fecha_hasta: null },
    saldo_actual: '-0.01',
    saldo_notas: '0.00',
    saldo_a_favor: '0.01',
    notas: [],
    pagos: [],
    siguiente_notas: null,
    siguiente_pagos: null,
  },
});
describe('estado de cuenta PDF', () => {
  it('formatea agregados grandes y saldo negativo sin perder centavos', () => {
    expect(formatearImporteAgregado('999999999999999999.99')).toBe('$999,999,999,999,999,999.99');
    expect(formatearImporteAgregado('-0.01')).toBe('-$0.01');
    expect(() => formatearImporteAgregado('1e12')).toThrow();
  });
  it('conserva claridad de periodo, saldo a favor y alcance sin publicar identificadores', () => {
    const d = datos(),
      p = plantillaEstadoCuentaPdf(d),
      texto = JSON.stringify(p);
    expect(texto).toContain('-$0.01');
    expect(texto).toContain('no cambian el saldo vigente');
    expect(texto).not.toContain(d.cuenta.cliente.id);
    expect(p.pageSize).toBe('A4');
  });
  it('rechaza PDF parcial y metadatos con saldos contradictorios', () => {
    const d = datos();
    expect(
      estadoCuentaPdfEntradaSchema.safeParse({
        ...d,
        cuenta: { ...d.cuenta, siguiente_notas: crearId() },
      }).success,
    ).toBe(false);
    expect(
      estadoCuentaPdfEntradaSchema.safeParse({
        ...d,
        cuenta: { ...d.cuenta, saldo_actual: '1.00' },
      }).success,
    ).toBe(false);
  });
});
