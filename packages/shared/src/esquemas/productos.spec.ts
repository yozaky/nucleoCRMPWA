import { describe, expect, it } from 'vitest';
import { productosConsultaSchema, productosListaRespuestaSchema } from './catalogos.js';
import {
  productoActualizarSchema,
  productoCrearSchema,
  productoEliminarSchema,
  productoRespuestaSchema,
  productoSchema,
  productoImagenCargaSchema,
  productoImagenConsultaSchema,
} from './crm-catalogo.js';

describe('contrato de imágenes de producto', () => {
  it('transforma exclusivamente versión textual canónica y no admite campos de servidor', () => {
    expect(productoImagenCargaSchema.parse({ version: '1' })).toEqual({ version: 1 });
    expect(productoImagenCargaSchema.parse({ version: '2147483647' }).version).toBe(2147483647);
    for (const version of [
      '0',
      '01',
      '-1',
      ' 1',
      '1 ',
      '1.0',
      '1e2',
      '2147483648',
      '',
      1,
      ['1'],
      null,
    ])
      expect(productoImagenCargaSchema.safeParse({ version }).success).toBe(false);
    for (const campo of ['empresa_id', 'ruta_storage', 'sha256', 'costo', 'imagen_archivo_id'])
      expect(productoImagenCargaSchema.safeParse({ version: '1', [campo]: 'dato' }).success).toBe(
        false,
      );
  });
  it('consulta solo la imagen o miniatura y rechaza referencias arbitrarias', () => {
    expect(productoImagenConsultaSchema.parse({})).toEqual({ variante: 'imagen' });
    expect(productoImagenConsultaSchema.parse({ variante: 'miniatura' }).variante).toBe(
      'miniatura',
    );
    for (const entrada of [
      { variante: 'original' },
      { variante: ['imagen'] },
      { ruta: '../otro' },
      { archivo_id: id },
    ])
      expect(productoImagenConsultaSchema.safeParse(entrada).success).toBe(false);
  });
});

const id = '019a6012-8e50-7000-8000-000000000001';
const empresaId = '019a6012-8e50-7000-8000-000000000002';
const fecha = '2026-10-18T12:00:00.000Z';
const productoSinCosto = {
  id,
  empresa_id: empresaId,
  creado_en: fecha,
  actualizado_en: fecha,
  eliminado_en: null,
  creado_por: null,
  actualizado_por: null,
  version: 1,
  tipo: 'producto',
  sku: 'SKU-SINTETICO',
  codigo_barras: '000000000001',
  nombre: 'Producto sintético',
  descripcion: null,
  categoria_id: null,
  unidad_id: id,
  impuesto_id: id,
  precio_venta: '999999999999.99',
  precio_incluye_iva: true,
  controla_inventario: true,
  stock_minimo: '0.001',
  clave_prod_serv_sat: null,
  imagen_archivo_id: null,
  activo: true,
};

describe('consulta de productos', () => {
  it('usa el tamaño de página común y recorta la búsqueda', () => {
    expect(productosConsultaSchema.parse({})).toEqual({ limit: 50 });
    expect(productosConsultaSchema.parse({ q: ' José ' })).toEqual({ limit: 50, q: 'José' });
  });

  it('combina filtros de categoría, tipo y estado con cursor y búsqueda', () => {
    expect(
      productosConsultaSchema.parse({
        limit: '2',
        cursor: id,
        q: 'Herramienta',
        categoria_id: empresaId,
        tipo: 'producto',
        activo: 'false',
      }),
    ).toEqual({
      limit: 2,
      cursor: id,
      q: 'Herramienta',
      categoria_id: empresaId,
      tipo: 'producto',
      activo: 'false',
    });
  });

  it('conserva ambos estados textuales y los dos tipos disponibles', () => {
    for (const tipo of ['producto', 'servicio'])
      for (const activo of ['true', 'false'])
        expect(productosConsultaSchema.parse({ tipo, activo })).toEqual({
          limit: 50,
          tipo,
          activo,
        });
  });

  it.each([
    { limit: '0' },
    { limit: '51' },
    { limit: '1.5' },
    { limit: 2 },
    { limit: ['2', '3'] },
    { q: 'x'.repeat(201) },
    { q: ['José'] },
    { cursor: 'inválido' },
    { cursor: '00000000-0000-4000-8000-000000000001' },
    { categoria_id: 'otra' },
    { categoria_id: null },
    { tipo: 'otro' },
    { activo: false },
    { activo: '0' },
    { activo: ['true', 'false'] },
    { empresa_id: empresaId },
    { incluir_costo: 'true' },
  ])('rechaza filtros inválidos o decisiones del servidor: %j', (consulta) => {
    expect(productosConsultaSchema.safeParse(consulta).success).toBe(false);
  });
});

describe('respuesta pública de productos y costos', () => {
  it('distingue costo omitido por permiso de costo desconocido nulo', () => {
    const sinCosto = productoRespuestaSchema.parse(productoSinCosto);
    expect(sinCosto).toEqual(productoSinCosto);
    expect(Object.hasOwn(sinCosto, 'costo')).toBe(false);
    const desconocido = productoRespuestaSchema.parse({ ...productoSinCosto, costo: null });
    expect(Object.hasOwn(desconocido, 'costo')).toBe(true);
    expect(desconocido.costo).toBeNull();
  });

  it.each(['0.00', '0.01', '999999999999.99'])(
    'conserva costo %s y precio como cadenas decimales',
    (costo) => {
      const producto = productoRespuestaSchema.parse({ ...productoSinCosto, costo });
      expect(producto.costo).toBe(costo);
      expect(producto.precio_venta).toBe('999999999999.99');
      expect(producto.stock_minimo).toBe('0.001');
    },
  );

  it.each([0.01, '-0.01', '0.001', '1000000000000.00', '1e2', '1,000.00'])(
    'rechaza costo fuera del contrato decimal: %j',
    (costo) => {
      expect(productoRespuestaSchema.safeParse({ ...productoSinCosto, costo }).success).toBe(false);
    },
  );

  it('mantiene el costo obligatorio en el contrato interno de la entidad', () => {
    expect(productoSchema.safeParse(productoSinCosto).success).toBe(false);
    expect(productoSchema.parse({ ...productoSinCosto, costo: null }).costo).toBeNull();
  });

  it('conserva la restricción de servicios sin control de inventario', () => {
    expect(
      productoRespuestaSchema.safeParse({ ...productoSinCosto, tipo: 'servicio' }).success,
    ).toBe(false);
    expect(
      productoRespuestaSchema.parse({
        ...productoSinCosto,
        tipo: 'servicio',
        controla_inventario: false,
      }).tipo,
    ).toBe('servicio');
  });

  it.each([
    { secreto: 'No exponer' },
    { ruta_storage: 'privado/sintetico' },
    { version: undefined },
    { creado_en: 'ayer' },
    { empresa_id: 'ajena' },
  ])('rechaza metadatos inválidos o campos privados: %j', (cambio) => {
    expect(productoRespuestaSchema.safeParse({ ...productoSinCosto, ...cambio }).success).toBe(
      false,
    );
  });

  it('pagina respuestas con o sin costo hasta cincuenta filas', () => {
    expect(productosListaRespuestaSchema.parse({ datos: [], siguiente_cursor: null })).toEqual({
      datos: [],
      siguiente_cursor: null,
    });
    const lista = productosListaRespuestaSchema.parse({
      datos: Array.from({ length: 50 }, (_, indice) =>
        indice % 2 ? { ...productoSinCosto, costo: null } : productoSinCosto,
      ),
      siguiente_cursor: id,
    });
    expect(lista.datos).toHaveLength(50);
    expect(Object.hasOwn(lista.datos[0] ?? {}, 'costo')).toBe(false);
    expect(lista.datos[1]?.costo).toBeNull();
    expect(
      productosListaRespuestaSchema.safeParse({
        datos: Array.from({ length: 51 }, () => productoSinCosto),
        siguiente_cursor: id,
      }).success,
    ).toBe(false);
  });

  it('exige un cursor de respuesta válido y un sobre estricto', () => {
    for (const respuesta of [
      { datos: [productoSinCosto], siguiente_cursor: 'otro' },
      { datos: [productoSinCosto] },
      { datos: [productoSinCosto], siguiente_cursor: null, costo: '1.00' },
    ])
      expect(productosListaRespuestaSchema.safeParse(respuesta).success).toBe(false);
  });
});

describe('mutaciones de productos', () => {
  it.each([
    { version: 1 },
    { version: 1, nombre: undefined },
    { nombre: 'Sin versión' },
    { version: '1', nombre: 'Tipo inválido' },
    { version: 0, nombre: 'Cero' },
    { version: 1, empresa_id: empresaId, nombre: 'Ajeno' },
  ])('rechaza cambios vacíos o versiones inválidas: %j', (datos) => {
    expect(productoActualizarSchema.safeParse(datos).success).toBe(false);
  });

  it('permite limpiar costo explícitamente y mantiene omitido un costo sin cambio', () => {
    expect(productoActualizarSchema.parse({ version: 1, costo: null })).toEqual({
      version: 1,
      costo: null,
    });
    const cambio = productoActualizarSchema.parse({ version: 1, nombre: 'Nuevo nombre' });
    expect(Object.hasOwn(cambio, 'costo')).toBe(false);
  });

  it('valida las reglas de inventario al combinar el cambio con el producto actual', () => {
    const cambio = productoActualizarSchema.parse({ version: 1, tipo: 'servicio' });
    expect(productoSchema.safeParse({ ...productoSinCosto, costo: null, ...cambio }).success).toBe(
      false,
    );
    expect(
      productoSchema.safeParse({
        ...productoSinCosto,
        costo: null,
        ...cambio,
        controla_inventario: false,
      }).success,
    ).toBe(true);
    expect(
      productoCrearSchema.safeParse({
        tipo: 'servicio',
        nombre: 'Servicio sintético',
        unidad_id: id,
        impuesto_id: id,
        precio_venta: '0.01',
        precio_incluye_iva: false,
        controla_inventario: false,
        activo: true,
      }).success,
    ).toBe(true);
  });

  it.each([{}, { version: 0 }, { version: '1' }, { version: 1, empresa_id: empresaId }])(
    'exige la versión y un cuerpo estricto al retirar: %j',
    (datos) => {
      expect(productoEliminarSchema.safeParse(datos).success).toBe(false);
    },
  );
  it('acepta retirar con una versión conocida', () => {
    expect(productoEliminarSchema.parse({ version: 2 })).toEqual({ version: 2 });
  });
});
