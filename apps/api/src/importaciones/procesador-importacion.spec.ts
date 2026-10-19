import { describe, expect, it } from '@jest/globals';
import ExcelJS from 'exceljs';
import { crearId } from 'shared';
import { LectorImportacion } from './lector-importacion.js';
import { ProcesadorImportacion, type CatalogosImportacion } from './procesador-importacion.js';
import { plantillaImportacion } from './plantillas-importacion.js';

class LectorTexto extends LectorImportacion {
  protected override async detectarTipo(): Promise<undefined> {
    return undefined;
  }
}
class LectorExcel extends LectorImportacion {
  protected override async detectarTipo(): Promise<string> {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
}
const catalogos: CatalogosImportacion = {
  unidades: [{ id: crearId(), clave_sat: 'H87' }],
  impuestos: [
    { id: crearId(), clave: 'iva_16' },
    { id: crearId(), clave: 'exento' },
  ],
};
const clientes = {
  tipo: 'clientes',
  mapeo_columnas: {
    Nombre: 'nombre',
    Correo: 'correo',
    CP: 'cp_fiscal',
    WhatsApp: 'whatsapp',
    Contacto: 'acepta_contacto',
  },
};
const productos = {
  tipo: 'productos',
  mapeo_columnas: {
    Nombre: 'nombre',
    Precio: 'precio_venta',
    SKU: 'sku',
    Inventario: 'controla_inventario',
  },
};

describe('ProcesadorImportacion', () => {
  it('clasifica 200 filas y diez erróneas, normaliza y limita la vista previa', async () => {
    const csv =
      'Nombre,Correo,CP,WhatsApp,Contacto\n' +
      Array.from(
        { length: 200 },
        (_, i) =>
          `Cliente ${i},${i % 20 === 0 ? 'correo-privado-sintetico' : `cliente${i}@ejemplo.invalid`},00123,55 0000 0001,${i === 1 ? 'no' : 'si'}`,
      ).join('\n');
    const r = await new ProcesadorImportacion(new LectorTexto()).validar(
      Buffer.from(csv),
      clientes,
    );
    expect([r.total_filas, r.filas_ok, r.filas_error, r.muestra.length]).toEqual([
      200, 190, 10, 20,
    ]);
    expect(r.filas.filter((f) => f.datos === null).map((f) => f.fila)).toEqual(
      Array.from({ length: 10 }, (_, i) => 2 + i * 20),
    );
    expect(r.filas[1]?.datos).toMatchObject({
      nombre: 'Cliente 1',
      correo: 'cliente1@ejemplo.invalid',
      cp_fiscal: '00123',
      whatsapp: '+525500000001',
      acepta_contacto: false,
      ciclo: 'cliente',
      tipo: 'persona',
    });
    expect(JSON.stringify(r.filas.filter((f) => !f.datos))).not.toContain(
      'correo-privado-sintetico',
    );
  });
  it('cuenta una fila con dos problemas una sola vez y conserva su ordinal', async () => {
    const r = await new ProcesadorImportacion(new LectorTexto()).validar(
      Buffer.from('Nombre,Correo,CP,WhatsApp,Contacto\n\nCliente,dato-privado,123,55 0000 0001,si'),
      clientes,
    );
    expect([r.total_filas, r.filas_error, r.filas[0]?.fila]).toEqual([1, 1, 3]);
    expect(r.filas[0]?.errores.map((e) => e.campo).sort()).toEqual(['correo', 'cp_fiscal']);
    expect(JSON.stringify(r.filas[0])).not.toContain('dato-privado');
  });
  it('reporta una fila corta o larga sin descartar las filas válidas', async () => {
    const r = await new ProcesadorImportacion(new LectorTexto()).validar(
      Buffer.from('Nombre,Correo\nCliente,a@ejemplo.invalid\nCorto\nLargo,b@ejemplo.invalid,extra'),
      { tipo: 'clientes', mapeo_columnas: { Nombre: 'nombre', Correo: 'correo' } },
    );
    expect([r.filas_ok, r.filas_error]).toEqual([1, 2]);
    expect(r.filas.slice(1).every((f) => f.errores.some((e) => e.campo === null))).toBe(true);
  });
  it.each([
    { tipo: 'clientes', mapeo_columnas: { Inexistente: 'nombre' } },
    { tipo: 'clientes', mapeo_columnas: { Nombre: 'nombre', Otro: 'empresa_id' } },
    { tipo: 'clientes', mapeo_columnas: { Nombre: 'nombre', Otro: 'nombre' } },
    { tipo: 'productos', mapeo_columnas: { Nombre: 'nombre' } },
  ])('rechaza mapeo inválido antes de interpretar filas', async (entrada) => {
    await expect(
      new ProcesadorImportacion(new LectorTexto()).validar(Buffer.from('Nombre\nCliente'), entrada),
    ).rejects.toMatchObject({ status: 400 });
  });
  it('resuelve catálogos y conserva centavos, milésimas y códigos sin redondear', async () => {
    const r = await new ProcesadorImportacion(new LectorTexto()).validar(
      Buffer.from('Nombre,Precio,SKU,Inventario,Minimo,Costo\nProducto,0.29,00001,si,0.125,0.01'),
      {
        tipo: 'productos',
        mapeo_columnas: { ...productos.mapeo_columnas, Minimo: 'stock_minimo', Costo: 'costo' },
      },
      catalogos,
    );
    expect(r.filas_ok).toBe(1);
    expect(r.filas[0]?.datos).toMatchObject({
      precio_venta: '0.29',
      costo: '0.01',
      stock_minimo: '0.125',
      sku: '00001',
      controla_inventario: true,
      unidad_id: catalogos.unidades[0]?.id,
      impuesto_id: catalogos.impuestos[0]?.id,
      precio_incluye_iva: false,
      activo: true,
    });
  });
  it.each(['$19.99', '1,000.00', '0.001', '-1.00', '0.30000000000000004'])(
    'rechaza importe textual no canónico %s',
    async (precio) => {
      const csv = `Nombre,Precio,SKU,Inventario\nProducto,"${precio}",00001,no`;
      const r = await new ProcesadorImportacion(new LectorTexto()).validar(
        Buffer.from(csv),
        productos,
        catalogos,
      );
      expect(r.filas_error).toBe(1);
      expect(r.filas[0]?.errores.some((e) => e.campo === 'precio_venta')).toBe(true);
    },
  );
  it('rechaza servicio con inventario y catálogos ausentes o ambiguos', async () => {
    const entrada = {
      tipo: 'productos',
      mapeo_columnas: { ...productos.mapeo_columnas, Tipo: 'tipo' },
    };
    const contenido = Buffer.from(
      'Nombre,Precio,SKU,Inventario,Tipo\nServicio,19.99,00001,si,servicio',
    );
    const r = await new ProcesadorImportacion(new LectorTexto()).validar(
      contenido,
      entrada,
      catalogos,
    );
    expect(r.filas[0]?.errores.some((e) => e.campo === 'controla_inventario')).toBe(true);
    const ambiguo = {
      ...catalogos,
      unidades: [...catalogos.unidades, { id: crearId(), clave_sat: 'H87' }],
    };
    const otro = await new ProcesadorImportacion(new LectorTexto()).validar(
      contenido,
      entrada,
      ambiguo,
    );
    expect(otro.filas[0]?.errores.some((e) => e.campo === 'unidad_clave')).toBe(true);
    const sinCatalogos = await new ProcesadorImportacion(new LectorTexto()).validar(
      contenido,
      entrada,
    );
    expect(sinCatalogos.filas[0]?.errores.some((e) => e.campo === 'impuesto_clave')).toBe(true);
  });
  it('lee decimales numéricos de Excel como texto pero exige códigos y teléfonos textuales', async () => {
    const libro = new ExcelJS.Workbook();
    libro.addWorksheet('Datos').addRows([
      ['Nombre', 'Precio', 'SKU', 'Inventario'],
      ['Producto', 19.99, '00001', true],
      ['Otro', 19.99, 1, true],
      ['Número impreciso', 0.1 + 0.2, '00002', false],
    ]);
    const r = await new ProcesadorImportacion(new LectorExcel()).validar(
      Buffer.from(await libro.xlsx.writeBuffer()),
      productos,
      catalogos,
    );
    expect([r.filas_ok, r.filas_error]).toEqual([1, 2]);
    expect(r.filas[0]?.datos).toMatchObject({
      precio_venta: '19.99',
      sku: '00001',
      controla_inventario: true,
    });
    expect(r.filas[1]?.errores.some((e) => e.campo === 'sku')).toBe(true);
  });
  it('una fórmula no se aplica aunque su columna esté fuera del mapeo', async () => {
    const libro = new ExcelJS.Workbook();
    libro.addWorksheet('Datos').addRows([
      ['Nombre', 'Oculta'],
      ['Cliente', { formula: '1+1', result: 2 }],
    ]);
    const r = await new ProcesadorImportacion(new LectorExcel()).validar(
      Buffer.from(await libro.xlsx.writeBuffer()),
      { tipo: 'clientes', mapeo_columnas: { Nombre: 'nombre' } },
    );
    expect(r.filas[0]?.datos).toBeNull();
    expect(r.filas[0]?.errores).toHaveLength(1);
  });
  it.each(['clientes', 'productos'] as const)(
    'la plantilla %s se valida sin ajustes con catálogos vigentes',
    async (tipo) => {
      const plantilla = plantillaImportacion(tipo);
      expect(plantilla.nombre).toBe(`plantilla-${tipo}.csv`);
      expect(plantilla.contenido.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
      const r = await new ProcesadorImportacion(new LectorTexto()).validar(
        plantilla.contenido,
        { tipo, mapeo_columnas: plantilla.mapeo_columnas },
        catalogos,
      );
      expect([r.filas_ok, r.filas_error]).toEqual([1, 0]);
    },
  );
});
