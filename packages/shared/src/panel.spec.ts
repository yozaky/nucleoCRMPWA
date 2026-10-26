import { describe, expect, it } from 'vitest';
import { panelResumenSchema } from './esquemas/panel.js';
const ejemplo = () => ({
  generado_en: '2026-10-26T18:00:00Z',
  vigente_hasta: '2026-10-26T18:02:00Z',
  fecha_corte: '2026-10-26',
  zona_horaria: 'America/Mexico_City',
  alcance: 'todos',
  periodo: {
    inicio_mes: '2026-10-01',
    inicio_mes_anterior: '2026-09-01',
    fin_mes_anterior: '2026-09-30',
  },
  ventas: {
    mes_actual: '10.01',
    mes_anterior: '20.02',
    variacion_pct: '-50.00',
    serie: [{ fecha: '2026-10-01', total: '10.01' }],
  },
  cobranza: { pendiente: '30.03', vencida: '10.01' },
  cotizaciones: { abiertas: 1, evaluadas_mes: 3, ganadas_mes: 1, cierre_pct: '33.33' },
  inventario: { bajo_minimo: 2, alcance: 'todos' },
  tareas: { hoy: 3, alcance: 'todos' },
});
describe('contrato del panel', () => {
  it('admite centavos exactos y cinco indicadores sin datos personales', () => {
    expect(panelResumenSchema.parse(ejemplo()).ventas?.mes_actual).toBe('10.01');
  });
  it('admite métricas no autorizadas y comparación sin base', () => {
    const e = ejemplo();
    expect(
      panelResumenSchema.parse({
        ...e,
        ventas: { ...e.ventas, mes_anterior: '0.00', variacion_pct: null },
        tareas: null,
        inventario: null,
      }).tareas,
    ).toBeNull();
  });
  it.each([
    ['dinero numérico', { ventas: { ...ejemplo().ventas, mes_actual: 10.01 } }],
    ['variación inventada', { ventas: { ...ejemplo().ventas, variacion_pct: '50.00' } }],
    ['serie distinta', { ventas: { ...ejemplo().ventas, serie: [] } }],
    [
      'día fuera del mes',
      { ventas: { ...ejemplo().ventas, serie: [{ fecha: '2026-09-30', total: '10.01' }] } },
    ],
    ['saldo vencido mayor', { cobranza: { pendiente: '1.00', vencida: '2.00' } }],
    [
      'cierre fuera de rango',
      { cotizaciones: { abiertas: 0, evaluadas_mes: 1, ganadas_mes: 2, cierre_pct: '200.00' } },
    ],
    [
      'cierre sin base',
      { cotizaciones: { abiertas: 0, evaluadas_mes: 0, ganadas_mes: 0, cierre_pct: '0.00' } },
    ],
    ['conteo negativo', { inventario: { bajo_minimo: -1, alcance: 'todos' } }],
    ['vigencia excesiva', { vigente_hasta: '2026-10-26T18:06:00Z' }],
    ['atributo privado', { empresa_id: 'dato ajeno' }],
  ])('rechaza %s', (_nombre, cambio) => {
    expect(panelResumenSchema.safeParse({ ...ejemplo(), ...cambio }).success).toBe(false);
  });
});
