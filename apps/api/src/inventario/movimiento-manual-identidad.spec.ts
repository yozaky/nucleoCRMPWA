import { identidadMovimientoManual } from './movimiento-manual-identidad.js';
const id = '019a6012-8e50-7000-8000-000000000001',
  e = { almacen_id: id, producto_id: id, cantidad: '1', motivo: 'Conteo físico' };
describe('identidad privada de inventario', () => {
  it('normaliza decimales, nulos y espacios sin depender del reloj', () => {
    expect(identidadMovimientoManual('entrada', e, 'captura', id)).toEqual(
      identidadMovimientoManual(
        'entrada',
        { ...e, cantidad: '1.000', costo_unitario: null, motivo: ' Conteo físico ' },
        'captura',
        id,
      ),
    );
  });
  it('misma clave con captura, comando o actor diferente cambia la huella', () => {
    const a = identidadMovimientoManual('entrada', e, 'captura', id);
    for (const b of [
      identidadMovimientoManual('entrada', { ...e, cantidad: '2' }, 'captura', id),
      identidadMovimientoManual('salida', e, 'captura', id),
      identidadMovimientoManual('entrada', e, 'captura', '019a6012-8e50-7000-8000-000000000002'),
    ]) {
      expect(a.clave).toBe(b.clave);
      expect(a.huella).not.toBe(b.huella);
    }
  });
  it('el conteo final forma parte de la identidad y la clave no revela el texto recibido', () => {
    const a = identidadMovimientoManual(
      'ajuste',
      { almacen_id: id, producto_id: id, cantidad_final: '0', motivo: 'Conteo físico' },
      'clave-sintetica',
      id,
    );
    expect(a.clave).toMatch(/^manual:[a-f0-9]{64}$/);
    expect(a.clave).not.toContain('sintetica');
    expect(() => identidadMovimientoManual('entrada', e, '', id)).toThrow();
  });
});
