import { describe, expect, it } from 'vitest';
import {
  impuestoCrearSchema,
  impuestoActualizarSchema,
  impuestoDetalleSchema,
  impuestoEliminarSchema,
} from './crm-catalogo.js';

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

describe('detalle y mutación de impuestos versionados', () => {
  it('acepta una edición parcial y reserva la validación de la tasa compuesta para el servidor', () => {
    expect(impuestoActualizarSchema.parse({ version: 2, nombre: ' IVA editado ' })).toEqual({
      version: 2,
      nombre: 'IVA editado',
    });
    expect(impuestoActualizarSchema.parse({ version: 2, clave: 'exento', tasa: null })).toEqual({
      version: 2,
      clave: 'exento',
      tasa: null,
    });
    expect(impuestoEliminarSchema.parse({ version: 2 })).toEqual({ version: 2 });
  });
  it.each([
    {},
    { version: 1 },
    { version: 1, nombre: undefined },
    { nombre: 'Sin versión' },
    { version: '1', nombre: 'Texto' },
    { version: 0, nombre: 'Cero' },
    { version: 1, nombre: ' ' },
    { version: 1, tasa: 0.16 },
    { version: 1, tasa: '0.12345' },
    { version: 1, tipo: 'ISR' },
    { version: 1, nombre: 'Ajeno', empresa_id: id },
    { version: 1, nombre: 'Autor falso', actualizado_por: id },
    { version: 1, nombre: 'Retirada falsa', eliminado_en: '2026-10-18T12:00:00Z' },
  ])('rechaza edición fuera del contrato: %j', (datos) => {
    expect(impuestoActualizarSchema.safeParse(datos).success).toBe(false);
  });
  it.each([
    {},
    { version: 0 },
    { version: '1' },
    { version: 1, empresa_id: id },
    { version: 1, nombre: 'Extra' },
  ])('rechaza retirada fuera del contrato: %j', (datos) => {
    expect(impuestoEliminarSchema.safeParse(datos).success).toBe(false);
  });
  it('conserva metadatos en el detalle y distingue una retirada de una fila global', () => {
    const detalle = {
      ...entrada,
      codigo_sat: null,
      id,
      empresa_id: id,
      creado_en: '2026-10-18T12:00:00Z',
      actualizado_en: '2026-10-18T12:01:00Z',
      creado_por: id,
      actualizado_por: id,
      eliminado_en: null,
      version: 2,
    };
    expect(impuestoDetalleSchema.parse(detalle)).toEqual(detalle);
    expect(
      impuestoDetalleSchema.parse({ ...detalle, eliminado_en: detalle.actualizado_en }),
    ).toHaveProperty('eliminado_en', detalle.actualizado_en);
    expect(
      impuestoDetalleSchema.parse({
        ...detalle,
        empresa_id: null,
        creado_por: null,
        actualizado_por: null,
      }),
    ).toHaveProperty('empresa_id', null);
    expect(impuestoDetalleSchema.safeParse({ ...entrada, id, empresa_id: null }).success).toBe(
      false,
    );
    expect(impuestoDetalleSchema.safeParse({ ...detalle, secreto: 'No exponer' }).success).toBe(
      false,
    );
  });
});
