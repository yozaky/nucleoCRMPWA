import { describe, expect, it } from 'vitest';
import { crearId } from '../formatos.js';
import { direccionSchema } from './crm-catalogo.js';
import {
  direccionCrearEntradaSchema,
  direccionActualizarEntradaSchema,
  direccionEliminarEntradaSchema,
  direccionesConsultaSchema,
  direccionesListaRespuestaSchema,
  direccionSyncCrearSchema,
  direccionSyncActualizarSchema,
  direccionSyncEliminarSchema,
} from './direcciones.js';

const id = crearId();
const direccion = {
  id,
  empresa_id: crearId(),
  cliente_id: crearId(),
  creado_en: '2026-10-18T12:00:00Z',
  actualizado_en: '2026-10-18T12:00:00Z',
  eliminado_en: null,
  creado_por: null,
  actualizado_por: null,
  version: 1,
  tipo: 'fiscal',
  calle: 'Calle sintética',
  num_exterior: 'S/N',
  num_interior: '01-A',
  colonia: null,
  municipio: null,
  estado: null,
  cp: '01234',
  referencias: null,
};

describe('contratos REST de direcciones', () => {
  it('normaliza textos sin convertir el código postal ni los números de domicilio', () => {
    expect(
      direccionCrearEntradaSchema.parse({
        tipo: 'entrega',
        calle: ' Calle sintética ',
        colonia: ' Colonia sintética ',
        num_exterior: 'S/N',
        num_interior: '01-A',
        cp: '01234',
        referencias: null,
      }),
    ).toEqual({
      tipo: 'entrega',
      calle: 'Calle sintética',
      colonia: 'Colonia sintética',
      num_exterior: 'S/N',
      num_interior: '01-A',
      cp: '01234',
      referencias: null,
    });
  });
  it('exige calle y tipo fiscal o entrega y conserva los opcionales sin inventarlos', () => {
    expect(direccionCrearEntradaSchema.parse({ tipo: 'fiscal', calle: 'Calle sintética' })).toEqual(
      { tipo: 'fiscal', calle: 'Calle sintética' },
    );
    for (const datos of [
      { calle: 'Calle sintética' },
      { tipo: 'fiscal' },
      { tipo: 'otra', calle: 'Calle sintética' },
      { tipo: 'fiscal', calle: ' ' },
      { tipo: 'entrega', calle: 'Calle sintética', num_exterior: 15 },
      { tipo: 'fiscal', calle: 'Calle sintética', referencias: 'a'.repeat(10001) },
    ])
      expect(direccionCrearEntradaSchema.safeParse(datos).success).toBe(false);
  });
  it.each([1234, '1234', '012345', '01A34', {}])('rechaza el código postal inválido %j', (cp) => {
    expect(
      direccionCrearEntradaSchema.safeParse({ tipo: 'entrega', calle: 'Calle sintética', cp })
        .success,
    ).toBe(false);
  });
  it.each([
    'cliente_id',
    'empresa_id',
    'id',
    'version',
    'creado_por',
    'eliminado_en',
    'versiones_campos',
  ])('rechaza el campo de servidor %s en el alta', (campo) => {
    expect(
      direccionCrearEntradaSchema.safeParse({
        tipo: 'fiscal',
        calle: 'Calle sintética',
        [campo]: id,
      }).success,
    ).toBe(false);
  });
  it('exige versión y un cambio en PATCH, admite null y no permite trasladar la dirección', () => {
    expect(
      direccionActualizarEntradaSchema.parse({
        version: 1,
        cp: null,
        num_interior: null,
        tipo: 'entrega',
      }),
    ).toEqual({ version: 1, cp: null, num_interior: null, tipo: 'entrega' });
    for (const datos of [
      { version: 1 },
      { version: 1, calle: undefined },
      { calle: 'Cambio' },
      { version: 0, calle: 'Cambio' },
      { version: 1, cliente_id: id },
      { version: 1, cp: 1234 },
    ])
      expect(direccionActualizarEntradaSchema.safeParse(datos).success).toBe(false);
    expect(direccionEliminarEntradaSchema.parse({ version: 1 })).toEqual({ version: 1 });
    expect(direccionEliminarEntradaSchema.safeParse({ version: 1, cliente_id: id }).success).toBe(
      false,
    );
  });
  it('pagina por UUID y combina búsqueda y tipo sin admitir filtros de empresa o padre', () => {
    expect(direccionesConsultaSchema.parse({})).toEqual({ limit: 50 });
    expect(
      direccionesConsultaSchema.parse({ limit: '2', cursor: id, q: ' José ', tipo: 'entrega' }),
    ).toEqual({ limit: 2, cursor: id, q: 'José', tipo: 'entrega' });
    for (const datos of [
      { limit: '51' },
      { limit: '0' },
      { limit: 2 },
      { cursor: 'texto' },
      { q: ['uno', 'dos'] },
      { tipo: ['fiscal', 'entrega'] },
      { tipo: 'otra' },
      { cliente_id: id },
      { empresa_id: id },
    ])
      expect(direccionesConsultaSchema.safeParse(datos).success).toBe(false);
  });
  it('describe salidas con cp textual y sin metadatos privados, con un máximo de cincuenta por página', () => {
    expect(direccionSchema.parse(direccion)).toEqual(direccion);
    expect(() => direccionSchema.toJSONSchema({ io: 'output' })).not.toThrow();
    expect(direccionSchema.safeParse({ ...direccion, versiones_campos: {} }).success).toBe(false);
    expect(direccionSchema.safeParse({ ...direccion, cp: 1234 }).success).toBe(false);
    expect(
      direccionesListaRespuestaSchema.parse({ datos: [direccion], siguiente_cursor: id }),
    ).toEqual({ datos: [direccion], siguiente_cursor: id });
    expect(
      direccionesListaRespuestaSchema.safeParse({
        datos: Array.from({ length: 51 }, () => direccion),
        siguiente_cursor: null,
      }).success,
    ).toBe(false);
  });
});

describe('contratos de push de direcciones', () => {
  it('el alta requiere padre y conserva ceros iniciales, S/N y sufijos como texto', () => {
    expect(
      direccionSyncCrearSchema.parse({
        cliente_id: id,
        tipo: 'fiscal',
        calle: ' Calle sintética ',
        cp: '01234',
        num_exterior: 'S/N',
        num_interior: '01-A',
      }),
    ).toEqual({
      cliente_id: id,
      tipo: 'fiscal',
      calle: 'Calle sintética',
      cp: '01234',
      num_exterior: 'S/N',
      num_interior: '01-A',
    });
    expect(
      direccionSyncCrearSchema.safeParse({ tipo: 'fiscal', calle: 'Calle sintética' }).success,
    ).toBe(false);
    expect(
      direccionSyncCrearSchema.safeParse({ cliente_id: id, tipo: 'otra', calle: 'Calle sintética' })
        .success,
    ).toBe(false);
  });
  it.each([
    'cliente_id',
    'version',
    'empresa_id',
    'id',
    'versiones_campos',
    'eliminado_en',
    'creado_por',
    'actualizado_por',
  ])('la edición no recibe %s', (campo) => {
    expect(direccionSyncActualizarSchema.safeParse({ calle: 'Cambio', [campo]: id }).success).toBe(
      false,
    );
  });
  it('permite limpiar todos los opcionales, cambiar tipo y exige al menos un campo', () => {
    const cambios = {
      num_exterior: null,
      num_interior: null,
      colonia: null,
      municipio: null,
      estado: null,
      cp: null,
      referencias: null,
      tipo: 'entrega',
    };
    expect(direccionSyncActualizarSchema.parse(cambios)).toEqual(cambios);
    expect(direccionSyncActualizarSchema.safeParse({}).success).toBe(false);
    expect(direccionSyncActualizarSchema.safeParse({ calle: undefined }).success).toBe(false);
    expect(direccionSyncEliminarSchema.parse({})).toEqual({});
    expect(direccionSyncEliminarSchema.safeParse({ cliente_id: id }).success).toBe(false);
    expect(direccionSyncEliminarSchema.safeParse({ version: 1 }).success).toBe(false);
  });
  it.each([
    { cp: 1234 },
    { cp: '1234' },
    { cp: '01A34' },
    { num_exterior: 15 },
    { num_interior: 1 },
  ])('rechaza domicilio numérico o cp inválido: %j', (cambios) => {
    expect(direccionSyncActualizarSchema.safeParse(cambios).success).toBe(false);
    expect(
      direccionSyncCrearSchema.safeParse({
        cliente_id: id,
        tipo: 'entrega',
        calle: 'Calle sintética',
        ...cambios,
      }).success,
    ).toBe(false);
  });
});
