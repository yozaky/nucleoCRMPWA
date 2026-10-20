import { describe, expect, it } from 'vitest';
import { crearId } from '../formatos.js';
import {
  notaActualizarEntradaSchema,
  notaCrearEntradaSchema,
  notaEliminarEntradaSchema,
  notaRespuestaSchema,
  notasConsultaSchema,
  notasListaRespuestaSchema,
} from './notas.js';

describe('contratos REST de notas', () => {
  it('normaliza el contenido sin aceptar cliente, empresa o autor del cuerpo', () => {
    expect(notaCrearEntradaSchema.parse({ contenido: '  Llamar mañana  ', fijada: false })).toEqual(
      { contenido: 'Llamar mañana', fijada: false },
    );
    for (const campo of [
      'id',
      'cliente_id',
      'empresa_id',
      'autor_id',
      'creado_por',
      'actualizado_por',
      'version',
      'eliminado_en',
      'versiones_campos',
    ])
      expect(
        notaCrearEntradaSchema.safeParse({ contenido: 'Nota', fijada: false, [campo]: crearId() })
          .success,
      ).toBe(false);
  });
  it.each(['', '   ', 'x'.repeat(10001)])('rechaza contenido vacío o excesivo', (contenido) => {
    expect(notaCrearEntradaSchema.safeParse({ contenido, fijada: false }).success).toBe(false);
  });
  it('exige fijada como booleano y admite vínculo opcional y nulo', () => {
    expect(notaCrearEntradaSchema.safeParse({ contenido: 'Nota', fijada: 'false' }).success).toBe(
      false,
    );
    expect(notaCrearEntradaSchema.safeParse({ contenido: 'Nota' }).success).toBe(false);
    for (const oportunidad_id of [null, crearId()])
      expect(
        notaCrearEntradaSchema.parse({ contenido: 'Nota', fijada: true, oportunidad_id })
          .oportunidad_id,
      ).toBe(oportunidad_id);
  });
  it('PATCH exige versión y un cambio; no cambia cliente ni autor', () => {
    expect(notaActualizarEntradaSchema.parse({ version: 1, fijada: false })).toEqual({
      version: 1,
      fijada: false,
    });
    expect(notaActualizarEntradaSchema.parse({ version: 1, oportunidad_id: null })).toEqual({
      version: 1,
      oportunidad_id: null,
    });
    for (const entrada of [
      { version: 1 },
      { contenido: 'Nota' },
      { version: 0, contenido: 'Nota' },
      { version: 1, cliente_id: crearId() },
      { version: 1, autor_id: crearId() },
      { version: 1, contenido: null },
    ])
      expect(notaActualizarEntradaSchema.safeParse(entrada).success).toBe(false);
    expect(notaEliminarEntradaSchema.parse({ version: 2 })).toEqual({ version: 2 });
    expect(notaEliminarEntradaSchema.safeParse({ version: 1, contenido: 'Nota' }).success).toBe(
      false,
    );
  });
  it('consulta acotada por cursor y búsqueda; rechaza seleccionar empresa o padre', () => {
    expect(notasConsultaSchema.parse({})).toEqual({ limit: 50 });
    const id = crearId();
    expect(notasConsultaSchema.parse({ limit: '2', cursor: id, q: ' José ' })).toEqual({
      limit: 2,
      cursor: id,
      q: 'José',
    });
    for (const entrada of [
      { limit: 51 },
      { limit: 0 },
      { cursor: 'invalido' },
      { empresa_id: id },
      { cliente_id: id },
      { autor_id: id },
    ])
      expect(notasConsultaSchema.safeParse(entrada).success).toBe(false);
  });
  it('la salida no admite metadatos privados y limita la página a cincuenta', () => {
    const ahora = new Date().toISOString();
    const nota = {
      id: crearId(),
      empresa_id: crearId(),
      cliente_id: crearId(),
      autor_id: crearId(),
      creado_en: ahora,
      actualizado_en: ahora,
      eliminado_en: null,
      creado_por: null,
      actualizado_por: null,
      version: 1,
      oportunidad_id: null,
      contenido: 'Nota sintética',
      fijada: false,
    };
    expect(notaRespuestaSchema.parse(nota)).toEqual(nota);
    expect(
      notaRespuestaSchema.safeParse({ ...nota, versiones_campos: { contenido: 1 } }).success,
    ).toBe(false);
    expect(
      notasListaRespuestaSchema.safeParse({
        datos: Array.from({ length: 51 }, () => nota),
        siguiente_cursor: null,
      }).success,
    ).toBe(false);
  });
});
