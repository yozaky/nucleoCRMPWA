import { describe, expect, it } from 'vitest';
import { clienteCrearSchema } from './crm-catalogo.js';
import {
  clienteActualizarEntradaSchema,
  clienteEliminarSchema,
  clienteRespuestaSchema,
  clientesConsultaSchema,
  clientesListaRespuestaSchema,
} from './clientes.js';

const id = '019a6012-8e50-7000-8000-000000000001';
describe('contratos REST de clientes', () => {
  it('limita páginas y admite búsqueda y filtros tipados sin campos de empresa', () => {
    expect(clientesConsultaSchema.parse({})).toEqual({ limit: 50 });
    expect(
      clientesConsultaSchema.parse({
        limit: '2',
        cursor: id,
        q: ' José ',
        responsable_id: id,
        ciclo: 'prospecto',
      }),
    ).toEqual({ limit: 2, cursor: id, q: 'José', responsable_id: id, ciclo: 'prospecto' });
  });
  it.each([
    { limit: '51' },
    { limit: '0' },
    { limit: 1 },
    { limit: '01' },
    { cursor: 'texto' },
    { responsable_id: 'otro' },
    { ciclo: 'otro' },
    { empresa_id: id },
    { q: ['José'] },
    { q: 'a'.repeat(201) },
  ])('rechaza consulta inválida %j', (consulta) => {
    expect(clientesConsultaSchema.safeParse(consulta).success).toBe(false);
  });
  it('normaliza WhatsApp y correo sin inventar consentimiento de contacto', () => {
    const datos = clienteCrearSchema.parse({
      tipo: 'persona',
      nombre: ' José ',
      ciclo: 'cliente',
      whatsapp: '55 0000 0002',
      correo: 'PRUEBA@EJEMPLO.INVALID',
      acepta_contacto: false,
    });
    expect(datos).toMatchObject({
      nombre: 'José',
      whatsapp: '+525500000002',
      correo: 'prueba@ejemplo.invalid',
      acepta_contacto: false,
    });
    expect(clienteCrearSchema.safeParse({ ...datos, saldo_cache: '0.01' }).success).toBe(false);
  });
  it('exige versión y un cambio real en PATCH y solo versión en DELETE', () => {
    expect(clienteActualizarEntradaSchema.safeParse({ version: 1 }).success).toBe(false);
    expect(clienteActualizarEntradaSchema.safeParse({ nombre: 'Cambio' }).success).toBe(false);
    expect(clienteActualizarEntradaSchema.parse({ version: 1, acepta_contacto: false })).toEqual({
      version: 1,
      acepta_contacto: false,
    });
    expect(
      clienteActualizarEntradaSchema.safeParse({ version: 1, versiones_campos: {} }).success,
    ).toBe(false);
    expect(clienteEliminarSchema.parse({ version: 1 })).toEqual({ version: 1 });
    expect(clienteEliminarSchema.safeParse({ version: 1, empresa_id: id }).success).toBe(false);
  });
  it('la respuesta de caja admite solo identidad, nombre, teléfono y saldo exacto', () => {
    const caja = { id, nombre: 'Persona sintética', telefono: null, saldo_cache: '-0.01' };
    expect(clienteRespuestaSchema.parse(caja)).toEqual(caja);
    expect(
      clienteRespuestaSchema.safeParse({ ...caja, correo: 'prueba@ejemplo.invalid' }).success,
    ).toBe(false);
    expect(clienteRespuestaSchema.safeParse({ ...caja, saldo_cache: -0.01 }).success).toBe(false);
    expect(clienteRespuestaSchema.safeParse({ ...caja, telefono: '55 0000 0001' }).success).toBe(
      false,
    );
    expect(clientesListaRespuestaSchema.parse({ datos: [caja], siguiente_cursor: id })).toEqual({
      datos: [caja],
      siguiente_cursor: id,
    });
    expect(
      clientesListaRespuestaSchema.safeParse({
        datos: Array.from({ length: 51 }, () => caja),
        siguiente_cursor: null,
      }).success,
    ).toBe(false);
  });
});
