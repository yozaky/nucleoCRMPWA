import { describe, expect, it } from 'vitest';
import { TEXTOS_INTERFAZ } from './textos-interfaz.js';

describe('vocabulario de la interfaz del negocio', () => {
  it('mantiene claves internas y separa los nombres visibles', () => {
    expect(Object.keys(TEXTOS_INTERFAZ).sort()).toEqual([
      'bitacora',
      'cobranza',
      'oportunidades',
      'panel',
      'sincronizacion',
    ]);
    expect(Object.values(TEXTOS_INTERFAZ).map((grupo) => grupo.titulo)).toEqual([
      'Posibles ventas',
      'Cobros',
      'Resumen',
      'Estado de guardado',
      'Historial de movimientos',
    ]);
  });

  it('explica posibles ventas sin tecnicismos y distingue las acciones de cobro', () => {
    expect(TEXTOS_INTERFAZ.oportunidades.descripcion).toContain('podrían comprarte');
    expect(TEXTOS_INTERFAZ.cobranza.registrar).toBe('Registrar cobro');
    expect(TEXTOS_INTERFAZ.cobranza.historial).toBe('Historial de cobros');
    expect(TEXTOS_INTERFAZ.cobranza.detalle).toBe('Detalle del cobro');
  });

  it('define cuatro estados de guardado distintos y una explicación sin red', () => {
    const { alDia, enviando, pendiente, atencion, sinConexion } = TEXTOS_INTERFAZ.sincronizacion;
    expect(new Set([alDia, enviando, pendiente, atencion]).size).toBe(4);
    expect(sinConexion).toBe('Se enviará cuando haya internet');
    expect(alDia).not.toMatch(/respaldado|nube/);
  });
});
