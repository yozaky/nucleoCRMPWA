import { describe, expect, it } from 'vitest';
import { impuestoCrearSchema } from './crm-catalogo.js';

const entrada = {
  clave: 'iva_16',
  nombre: 'IVA sintético',
  tipo: 'IVA',
  tasa: '0.16',
};
const id = '019a6012-8e50-7000-8000-000000000001';

describe('alta de impuestos propios', () => {
  it.each([
    ['iva_16', '0.1600'],
    ['iva_8', '0.08'],
    ['iva_0', '0.0000'],
    ['exento', null],
  ] as const)('acepta IVA con clave %s y su tasa correspondiente', (clave, tasa) => {
    const datos = { ...entrada, clave, tasa };
    expect(impuestoCrearSchema.parse(datos)).toEqual(datos);
  });

  it('recorta nombre y código SAT sin completar un código omitido', () => {
    expect(impuestoCrearSchema.parse({ ...entrada, nombre: ' IVA sintético ' })).toEqual(entrada);
    expect(impuestoCrearSchema.parse({ ...entrada, codigo_sat: ' 002 ' })).toEqual({
      ...entrada,
      codigo_sat: '002',
    });
    expect(impuestoCrearSchema.parse({ ...entrada, codigo_sat: null })).toEqual({
      ...entrada,
      codigo_sat: null,
    });
  });

  it.each(['0', '0.0001', '0.2650', '1', '1.0000'])(
    'acepta tasa IEPS %s como texto dentro del rango',
    (tasa) => {
      const datos = { ...entrada, tipo: 'IEPS', tasa };
      expect(impuestoCrearSchema.parse(datos)).toEqual(datos);
    },
  );

  it('permite exento sin tasa para ambos tipos de impuesto', () => {
    for (const tipo of ['IVA', 'IEPS']) {
      const datos = { ...entrada, clave: 'exento', tipo, tasa: null };
      expect(impuestoCrearSchema.parse(datos)).toEqual(datos);
    }
  });

  it.each([
    ['iva_16', '0.08'],
    ['iva_8', '0.16'],
    ['iva_0', '0.0001'],
    ['iva_16', null],
    ['iva_8', null],
    ['iva_0', null],
  ] as const)('rechaza IVA con clave %s y tasa incompatible %s', (clave, tasa) => {
    expect(impuestoCrearSchema.safeParse({ ...entrada, clave, tasa }).success).toBe(false);
  });

  it.each(['IVA', 'IEPS'])('exento de tipo %s siempre exige tasa nula', (tipo) => {
    for (const tasa of ['0', '0.16'])
      expect(
        impuestoCrearSchema.safeParse({ ...entrada, clave: 'exento', tipo, tasa }).success,
      ).toBe(false);
  });

  it.each([
    null,
    0.16,
    '1.0001',
    '99',
    '-0.16',
    '0.12345',
    '0.00000',
    '1e-1',
    '0,16',
    '.16',
    '00.16',
    ' 0.16 ',
  ])('rechaza una tasa IEPS fuera del contrato: %j', (tasa) => {
    expect(impuestoCrearSchema.safeParse({ ...entrada, tipo: 'IEPS', tasa }).success).toBe(false);
  });

  it.each([
    { clave: 'otro' },
    { tipo: 'ISR' },
    { nombre: '' },
    { nombre: '   ' },
    { nombre: 'x'.repeat(201) },
    { codigo_sat: '' },
    { codigo_sat: '   ' },
    { codigo_sat: '12345678901' },
    { codigo_sat: 2 },
  ])('rechaza campos de identificación inválidos: %j', (cambio) => {
    expect(impuestoCrearSchema.safeParse({ ...entrada, ...cambio }).success).toBe(false);
  });

  it('exige clave, nombre, tipo y tasa al dar de alta', () => {
    for (const campo of ['clave', 'nombre', 'tipo', 'tasa']) {
      const incompleta = Object.fromEntries(
        Object.entries(entrada).filter(([clave]) => clave !== campo),
      );
      expect(impuestoCrearSchema.safeParse(incompleta).success).toBe(false);
    }
  });

  it.each([
    ['empresa_id', id],
    ['id', id],
    ['version', 1],
    ['creado_por', id],
    ['actualizado_por', id],
    ['creado_en', '2026-10-18T12:00:00.000Z'],
    ['actualizado_en', '2026-10-18T12:00:00.000Z'],
    ['eliminado_en', null],
    ['campo_extra', 'No admitir'],
  ] as const)('rechaza el campo del servidor o desconocido %s', (campo, valor) => {
    expect(impuestoCrearSchema.safeParse({ ...entrada, [campo]: valor }).success).toBe(false);
  });
});
