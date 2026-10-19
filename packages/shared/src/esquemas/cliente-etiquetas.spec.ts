import { describe, expect, it } from 'vitest';
import { crearId } from '../formatos.js';
import { clienteEtiquetaSchema } from './crm-catalogo.js';
import {
  clienteEtiquetasConsultaSchema,
  clienteEtiquetaAsignarEntradaSchema,
  clienteEtiquetaEliminarEntradaSchema,
  clienteEtiquetasListaRespuestaSchema,
  clienteEtiquetaSyncAsignarSchema,
  clienteEtiquetaSyncReactivarSchema,
  clienteEtiquetaSyncEliminarSchema,
} from './cliente-etiquetas.js';
const id = crearId();
describe('contratos REST de asociaciones de etiquetas', () => {
  it('distingue alta inicial de reactivación con versión explícita', () => {
    expect(clienteEtiquetaAsignarEntradaSchema.parse({ etiqueta_id: id, version: null })).toEqual({
      etiqueta_id: id,
      version: null,
    });
    expect(clienteEtiquetaAsignarEntradaSchema.parse({ etiqueta_id: id, version: 2 }).version).toBe(
      2,
    );
  });
  it.each(['id', 'empresa_id', 'cliente_id', 'creado_por', 'eliminado_en'])(
    'no permite modificar %s',
    (campo) => {
      expect(
        clienteEtiquetaAsignarEntradaSchema.safeParse({
          etiqueta_id: id,
          version: null,
          [campo]: id,
        }).success,
      ).toBe(false);
    },
  );
  it.each([undefined, 0, '1', -1])('rechaza versión inválida %j', (version) => {
    expect(
      clienteEtiquetaAsignarEntradaSchema.safeParse({ etiqueta_id: id, version }).success,
    ).toBe(false);
  });
  it('consulta activas por omisión o retiradas con búsqueda y páginas acotadas', () => {
    expect(clienteEtiquetasConsultaSchema.parse({})).toEqual({ limit: 50, estado: 'activa' });
    expect(
      clienteEtiquetasConsultaSchema.parse({
        estado: 'retirada',
        limit: '2',
        cursor: id,
        q: ' José ',
      }),
    ).toEqual({ estado: 'retirada', limit: 2, cursor: id, q: 'José' });
    for (const dato of [
      { estado: 'otra' },
      { limit: '51' },
      { cursor: 'otro' },
      { cliente_id: id },
      { empresa_id: id },
    ])
      expect(clienteEtiquetasConsultaSchema.safeParse(dato).success).toBe(false);
  });
  it('solo admite una versión positiva para la baja', () => {
    expect(clienteEtiquetaEliminarEntradaSchema.parse({ version: 1 })).toEqual({ version: 1 });
    for (const dato of [{}, { version: null }, { version: 0 }, { version: 1, etiqueta_id: id }])
      expect(clienteEtiquetaEliminarEntradaSchema.safeParse(dato).success).toBe(false);
  });
  it('devuelve metadatos públicos de la asociación y no mezcla el catálogo ni estado privado', () => {
    const fila = {
      id,
      empresa_id: id,
      cliente_id: id,
      etiqueta_id: id,
      creado_por: null,
      actualizado_por: null,
      creado_en: '2026-10-18T12:00:00Z',
      actualizado_en: '2026-10-18T12:00:00Z',
      eliminado_en: '2026-10-18T12:00:00Z',
      version: 2,
    };
    expect(
      clienteEtiquetasListaRespuestaSchema.parse({ datos: [fila], siguiente_cursor: null }).datos,
    ).toEqual([fila]);
    expect(clienteEtiquetaSchema.safeParse({ ...fila, nombre: 'Catálogo' }).success).toBe(false);
    expect(
      clienteEtiquetasListaRespuestaSchema.safeParse({
        datos: Array.from({ length: 51 }, () => fila),
        siguiente_cursor: null,
      }).success,
    ).toBe(false);
  });
});

describe('contratos de push de asociaciones de etiquetas', () => {
  it('asigna con las dos referencias y usa datos vacíos para reactivar o eliminar', () => {
    expect(clienteEtiquetaSyncAsignarSchema.parse({ cliente_id: id, etiqueta_id: id })).toEqual({
      cliente_id: id,
      etiqueta_id: id,
    });
    expect(clienteEtiquetaSyncReactivarSchema.parse({})).toEqual({});
    expect(clienteEtiquetaSyncEliminarSchema.parse({})).toEqual({});
    for (const datos of [
      {},
      { cliente_id: id },
      { etiqueta_id: id },
      { cliente_id: 'otro', etiqueta_id: id },
    ])
      expect(clienteEtiquetaSyncAsignarSchema.safeParse(datos).success).toBe(false);
  });
  it.each([
    'id',
    'empresa_id',
    'creado_por',
    'actualizado_por',
    'version',
    'eliminado_en',
    'versiones_campos',
  ])('no recibe el campo de servidor %s', (campo) => {
    expect(
      clienteEtiquetaSyncAsignarSchema.safeParse({ cliente_id: id, etiqueta_id: id, [campo]: id })
        .success,
    ).toBe(false);
    expect(clienteEtiquetaSyncReactivarSchema.safeParse({ [campo]: id }).success).toBe(false);
    expect(clienteEtiquetaSyncEliminarSchema.safeParse({ [campo]: id }).success).toBe(false);
  });
  it.each(['cliente_id', 'etiqueta_id'])('no traslada %s al reactivar ni retirar', (campo) => {
    expect(clienteEtiquetaSyncReactivarSchema.safeParse({ [campo]: id }).success).toBe(false);
    expect(clienteEtiquetaSyncEliminarSchema.safeParse({ [campo]: id }).success).toBe(false);
  });
});
