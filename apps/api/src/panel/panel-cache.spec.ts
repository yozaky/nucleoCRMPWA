import { PanelCache } from './panel-cache.js';
import type { PanelResumen } from 'shared';
const copia = (): PanelResumen => ({
  generado_en: '2026-10-26T12:00:00Z',
  vigente_hasta: '2026-10-26T12:02:00Z',
  fecha_corte: '2026-10-26',
  zona_horaria: 'America/Mexico_City',
  alcance: 'todos',
  periodo: {
    inicio_mes: '2026-10-01',
    inicio_mes_anterior: '2026-09-01',
    fin_mes_anterior: '2026-09-30',
  },
  ventas: null,
  cobranza: { pendiente: '10.01', vencida: '0.00' },
  cotizaciones: null,
  inventario: null,
  tareas: null,
});
describe('caché acotada del panel', () => {
  it('vence exactamente a los dos minutos', () => {
    const c = new PanelCache();
    c.guardar('a', copia());
    expect(c.leer('a', new Date('2026-10-26T12:01:59.999Z'))).not.toBeNull();
    expect(c.leer('a', new Date('2026-10-26T12:02:00Z'))).toBeNull();
  });
  it('separa claves y no conserva mutaciones del consumidor', () => {
    const c = new PanelCache(),
      r = copia();
    c.guardar('a', r);
    r.cobranza!.pendiente = '999.99';
    const primero = c.leer('a', new Date(r.generado_en));
    expect(primero?.cobranza?.pendiente).toBe('10.01');
    primero!.cobranza!.pendiente = '888.88';
    expect(c.leer('a', new Date(r.generado_en))?.cobranza?.pendiente).toBe('10.01');
    expect(c.leer('b', new Date(r.generado_en))).toBeNull();
  });
  it('limita la memoria a doscientos contextos y reemplaza la misma clave', () => {
    const c = new PanelCache();
    for (let i = 0; i < 201; i++) c.guardar(String(i), copia());
    expect(c.leer('0', new Date(copia().generado_en))).toBeNull();
    c.guardar('200', copia());
    expect(c.leer('1', new Date(copia().generado_en))).not.toBeNull();
  });
});
