import { describe, expect, it } from 'vitest';
import { crearId } from '../formatos.js';
import {
  contactoCrearEntradaSchema,
  contactoActualizarEntradaSchema,
  contactoEliminarEntradaSchema,
  contactoRespuestaSchema,
  contactosConsultaSchema,
  contactosListaRespuestaSchema,
  contactoSyncCrearSchema,
  contactoSyncActualizarSchema,
  contactoSyncEliminarSchema,
} from './contactos.js';

const id = crearId();
const contacto = {
  id,
  empresa_id: crearId(),
  cliente_id: crearId(),
  creado_en: '2026-10-18T12:00:00Z',
  actualizado_en: '2026-10-18T12:00:00Z',
  eliminado_en: null,
  creado_por: null,
  actualizado_por: null,
  version: 1,
  nombre: 'Contacto sintético',
  puesto: null,
  correo: null,
  telefono: null,
  whatsapp: null,
  es_principal: false,
};

describe('contratos REST de contactos', () => {
  it('normaliza el alta y conserva valores opcionales y el indicador principal explícito', () => {
    expect(
      contactoCrearEntradaSchema.parse({
        nombre: ' José sintético ',
        correo: 'PRUEBA@EJEMPLO.INVALID',
        telefono: '55 0000 0001',
        whatsapp: '55 0000 0002',
        es_principal: false,
      }),
    ).toEqual({
      nombre: 'José sintético',
      correo: 'prueba@ejemplo.invalid',
      telefono: '+525500000001',
      whatsapp: '+525500000002',
      es_principal: false,
    });
  });
  it.each([
    'cliente_id',
    'empresa_id',
    'id',
    'version',
    'creado_por',
    'eliminado_en',
    'versiones_campos',
  ])('no recibe el campo de servidor %s en el alta', (campo) => {
    expect(
      contactoCrearEntradaSchema.safeParse({
        nombre: 'Sintético',
        es_principal: false,
        [campo]: id,
      }).success,
    ).toBe(false);
  });
  it('exige versión y al menos un cambio en PATCH; permite limpiar opcionales y desmarcar principal', () => {
    expect(
      contactoActualizarEntradaSchema.parse({ version: 1, puesto: null, es_principal: false }),
    ).toEqual({ version: 1, puesto: null, es_principal: false });
    for (const datos of [
      { version: 1 },
      { version: 1, nombre: undefined },
      { nombre: 'Cambio' },
      { version: 0, nombre: 'Cambio' },
      { version: 1, cliente_id: id },
      { version: 1, whatsapp: 'texto' },
    ])
      expect(contactoActualizarEntradaSchema.safeParse(datos).success).toBe(false);
    expect(contactoEliminarEntradaSchema.parse({ version: 1 })).toEqual({ version: 1 });
    expect(contactoEliminarEntradaSchema.safeParse({ version: 1, cliente_id: id }).success).toBe(
      false,
    );
  });
  it('pagina hasta cincuenta por UUID y valida la búsqueda sin ampliar el padre', () => {
    expect(contactosConsultaSchema.parse({})).toEqual({ limit: 50 });
    expect(contactosConsultaSchema.parse({ limit: '2', cursor: id, q: ' José ' })).toEqual({
      limit: 2,
      cursor: id,
      q: 'José',
    });
    for (const datos of [
      { limit: '51' },
      { limit: '0' },
      { limit: 2 },
      { cursor: 'texto' },
      { q: ['uno', 'dos'] },
      { cliente_id: id },
      { empresa_id: id },
    ])
      expect(contactosConsultaSchema.safeParse(datos).success).toBe(false);
  });
  it('describe las salidas canónicas sin filtrar metadatos internos ni normalizar teléfonos inválidos', () => {
    expect(contactoRespuestaSchema.parse(contacto)).toEqual(contacto);
    expect(() => contactoRespuestaSchema.toJSONSchema({ io: 'output' })).not.toThrow();
    expect(contactoRespuestaSchema.safeParse({ ...contacto, versiones_campos: {} }).success).toBe(
      false,
    );
    expect(
      contactoRespuestaSchema.safeParse({ ...contacto, telefono: '55 0000 0001' }).success,
    ).toBe(false);
    expect(
      contactosListaRespuestaSchema.parse({ datos: [contacto], siguiente_cursor: id }),
    ).toEqual({ datos: [contacto], siguiente_cursor: id });
    expect(
      contactosListaRespuestaSchema.safeParse({
        datos: Array.from({ length: 51 }, () => contacto),
        siguiente_cursor: null,
      }).success,
    ).toBe(false);
  });
});

describe('contratos de push de contactos', () => {
  it('el alta requiere padre y normaliza correo y WhatsApp sin recibir identidad del servidor', () => {
    expect(
      contactoSyncCrearSchema.parse({
        cliente_id: id,
        nombre: ' Contacto sintético ',
        es_principal: false,
        correo: 'PRUEBA@EJEMPLO.INVALID',
        whatsapp: '55 0000 0001',
      }),
    ).toEqual({
      cliente_id: id,
      nombre: 'Contacto sintético',
      es_principal: false,
      correo: 'prueba@ejemplo.invalid',
      whatsapp: '+525500000001',
    });
    expect(
      contactoSyncCrearSchema.safeParse({ nombre: 'Sintético', es_principal: false }).success,
    ).toBe(false);
    expect(
      contactoSyncCrearSchema.safeParse({
        cliente_id: id,
        nombre: 'Sintético',
        es_principal: false,
        empresa_id: id,
      }).success,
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
    expect(contactoSyncActualizarSchema.safeParse({ nombre: 'Cambio', [campo]: id }).success).toBe(
      false,
    );
  });
  it('exige un cambio, admite null y false y deja la baja sin datos', () => {
    expect(contactoSyncActualizarSchema.parse({ puesto: null, es_principal: false })).toEqual({
      puesto: null,
      es_principal: false,
    });
    expect(contactoSyncActualizarSchema.safeParse({}).success).toBe(false);
    expect(contactoSyncActualizarSchema.safeParse({ nombre: undefined }).success).toBe(false);
    expect(contactoSyncEliminarSchema.parse({})).toEqual({});
    expect(contactoSyncEliminarSchema.safeParse({ cliente_id: id }).success).toBe(false);
    expect(contactoSyncEliminarSchema.safeParse({ version: 1 }).success).toBe(false);
  });
});
