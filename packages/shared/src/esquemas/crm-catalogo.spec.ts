import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  actividadSchema,
  almacenSchema,
  categoriaProductoActualizarSchema,
  categoriaProductoCrearSchema,
  categoriaProductoSchema,
  clienteActualizarSchema,
  clienteCrearSchema,
  clienteEtiquetaSchema,
  clienteSchema,
  contactoActualizarSchema,
  contactoCrearSchema,
  contactoSchema,
  direccionActualizarSchema,
  direccionCrearSchema,
  direccionSchema,
  etiquetaActualizarSchema,
  etiquetaCrearSchema,
  etiquetaSchema,
  existenciaSchema,
  importacionErrorSchema,
  importacionSchema,
  impuestoSchema,
  movimientoInventarioSchema,
  notaActualizarSchema,
  notaCrearSchema,
  notaSchema,
  oportunidadActualizarSchema,
  oportunidadCrearSchema,
  oportunidadSchema,
  pipelineEtapaSchema,
  plantillaMensajeSchema,
  productoActualizarSchema,
  productoCrearSchema,
  productoSchema,
  tareaActualizarSchema,
  tareaCrearSchema,
  tareaSchema,
  unidadMedidaSchema,
} from './crm-catalogo.js';

const id = '019a6012-8e50-7000-8000-000000000001';
const empresaId = '019a6012-8e50-7000-8000-000000000002';
const fecha = '2026-10-15T12:00:00Z';
const columnasEmpresa = {
  id,
  empresa_id: empresaId,
  creado_en: fecha,
  actualizado_en: fecha,
  creado_por: null,
  actualizado_por: null,
  version: 1,
};
const columnas = { ...columnasEmpresa, eliminado_en: null };
const cliente = {
  ...columnas,
  tipo: 'persona',
  nombre: 'Cliente de prueba',
  razon_social: null,
  rfc: null,
  regimen_fiscal: null,
  cp_fiscal: null,
  uso_cfdi_defecto: null,
  correo: null,
  telefono: null,
  whatsapp: null,
  origen: 'manual',
  ciclo: 'prospecto',
  responsable_id: null,
  limite_credito: null,
  dias_credito: 0,
  saldo_cache: '-0.01',
  acepta_contacto: false,
  aviso_entregado_en: null,
  bloqueado_en: null,
  anonimizado_en: null,
};
const productoEntrada = {
  tipo: 'producto',
  nombre: 'Producto de prueba',
  unidad_id: id,
  impuesto_id: id,
  precio_venta: '999999999999.99',
  precio_incluye_iva: true,
  controla_inventario: true,
  activo: true,
};
const producto = {
  ...columnas,
  ...productoEntrada,
  sku: null,
  codigo_barras: null,
  descripcion: null,
  categoria_id: null,
  costo: null,
  stock_minimo: '0.001',
  clave_prod_serv_sat: null,
  imagen_archivo_id: null,
};
const movimiento = {
  ...columnasEmpresa,
  almacen_id: id,
  producto_id: id,
  tipo: 'salida',
  cantidad: '-0.001',
  costo_unitario: '0.01',
  motivo: null,
  ref_tipo: 'nota_venta',
  ref_id: id,
  ref_partida_id: id,
  revierte_a: null,
  clave_idempotencia: `nv:${id}`,
  ocurrio_en: fecha,
};
const actividad = {
  ...columnasEmpresa,
  cliente_id: id,
  autor_id: null,
  tipo: 'llamada',
  resumen: 'Seguimiento de prueba',
  ref_tipo: null,
  ref_id: null,
  ocurrio_en: fecha,
};
const importacion = {
  ...columnas,
  tipo: 'clientes',
  archivo_id: id,
  estado: 'validada',
  total_filas: 10,
  filas_ok: 8,
  filas_error: 2,
  mapeo_columnas: { Nombre: 'nombre', Correo: 'correo' },
  creada_por: id,
};
const impuesto = {
  id,
  empresa_id: null,
  clave: 'iva_16',
  nombre: 'IVA 16 %',
  tipo: 'IVA',
  tasa: '0.1600',
  codigo_sat: '002',
};

const entidades = [
  { nombre: 'cliente', schema: clienteSchema, datos: cliente },
  {
    nombre: 'contacto',
    schema: contactoSchema,
    datos: {
      ...columnas,
      cliente_id: id,
      nombre: 'Contacto de prueba',
      puesto: null,
      correo: null,
      telefono: null,
      whatsapp: null,
      es_principal: false,
    },
  },
  {
    nombre: 'direccion',
    schema: direccionSchema,
    datos: {
      ...columnas,
      cliente_id: id,
      tipo: 'entrega',
      calle: 'Calle de prueba',
      num_exterior: null,
      num_interior: null,
      colonia: null,
      municipio: null,
      estado: null,
      cp: null,
      referencias: null,
    },
  },
  {
    nombre: 'etiqueta',
    schema: etiquetaSchema,
    datos: { ...columnas, nombre: 'Seguimiento', color: '#1B4965' },
  },
  {
    nombre: 'cliente_etiqueta',
    schema: clienteEtiquetaSchema,
    datos: { ...columnas, cliente_id: id, etiqueta_id: id },
  },
  {
    nombre: 'pipeline_etapa',
    schema: pipelineEtapaSchema,
    datos: { ...columnas, nombre: 'Prospecto', orden: 1, probabilidad: 0, tipo: 'abierta' },
  },
  {
    nombre: 'oportunidad',
    schema: oportunidadSchema,
    datos: {
      ...columnas,
      cliente_id: id,
      etapa_id: id,
      responsable_id: null,
      titulo: 'Venta de prueba',
      monto_estimado: '0.01',
      cierre_estimado: '2026-10-20',
      motivo_perdida: null,
      cerrada_en: null,
    },
  },
  {
    nombre: 'tarea',
    schema: tareaSchema,
    datos: {
      ...columnas,
      asignada_a: null,
      cliente_id: null,
      oportunidad_id: null,
      titulo: 'Revisar catálogo',
      descripcion: null,
      vence_en: null,
      recordar_en: null,
      prioridad: 'media',
      estado: 'pendiente',
      completada_en: null,
      origen_tipo: 'manual',
      origen_id: null,
    },
  },
  {
    nombre: 'nota',
    schema: notaSchema,
    datos: {
      ...columnas,
      cliente_id: id,
      oportunidad_id: null,
      autor_id: id,
      contenido: 'Nota de prueba',
      fijada: false,
    },
  },
  { nombre: 'actividad', schema: actividadSchema, datos: actividad },
  {
    nombre: 'plantilla_mensaje',
    schema: plantillaMensajeSchema,
    datos: {
      ...columnas,
      clave: 'seguimiento',
      canal: 'whatsapp',
      texto: '{{cliente}}, tu cotización {{folio}} está disponible.',
      activa: true,
    },
  },
  { nombre: 'importacion', schema: importacionSchema, datos: importacion },
  {
    nombre: 'importacion_error',
    schema: importacionErrorSchema,
    datos: {
      ...columnas,
      importacion_id: id,
      fila: 2,
      campo: 'telefono',
      mensaje: 'Revisa el teléfono.',
    },
  },
  {
    nombre: 'categoria_producto',
    schema: categoriaProductoSchema,
    datos: { ...columnas, padre_id: null, nombre: 'Categoría de prueba' },
  },
  {
    nombre: 'unidad_medida',
    schema: unidadMedidaSchema,
    datos: { id, clave_sat: 'H87', nombre: 'Pieza', abreviatura: 'pza' },
  },
  { nombre: 'impuesto', schema: impuestoSchema, datos: impuesto },
  { nombre: 'producto', schema: productoSchema, datos: producto },
  {
    nombre: 'almacen',
    schema: almacenSchema,
    datos: { ...columnas, nombre: 'Principal', es_principal: true, activo: true },
  },
  {
    nombre: 'existencia',
    schema: existenciaSchema,
    datos: { ...columnas, almacen_id: id, producto_id: id, cantidad: '-99999999999.999' },
  },
  { nombre: 'movimiento_inventario', schema: movimientoInventarioSchema, datos: movimiento },
] satisfies Array<{ nombre: string; schema: z.ZodType; datos: Record<string, unknown> }>;

const entradas = [
  {
    nombre: 'cliente',
    crear: clienteCrearSchema,
    actualizar: clienteActualizarSchema,
    datos: { tipo: 'persona', nombre: 'Cliente de prueba', ciclo: 'prospecto' },
  },
  {
    nombre: 'contacto',
    crear: contactoCrearSchema,
    actualizar: contactoActualizarSchema,
    datos: { cliente_id: id, nombre: 'Contacto de prueba', es_principal: false },
  },
  {
    nombre: 'direccion',
    crear: direccionCrearSchema,
    actualizar: direccionActualizarSchema,
    datos: { cliente_id: id, tipo: 'entrega', calle: 'Calle de prueba' },
  },
  {
    nombre: 'etiqueta',
    crear: etiquetaCrearSchema,
    actualizar: etiquetaActualizarSchema,
    datos: { nombre: 'Seguimiento' },
  },
  {
    nombre: 'categoria_producto',
    crear: categoriaProductoCrearSchema,
    actualizar: categoriaProductoActualizarSchema,
    datos: { nombre: 'Categoría de prueba' },
  },
  {
    nombre: 'producto',
    crear: productoCrearSchema,
    actualizar: productoActualizarSchema,
    datos: productoEntrada,
  },
  {
    nombre: 'nota',
    crear: notaCrearSchema,
    actualizar: notaActualizarSchema,
    datos: { cliente_id: id, contenido: 'Nota de prueba', fijada: false },
  },
  {
    nombre: 'tarea',
    crear: tareaCrearSchema,
    actualizar: tareaActualizarSchema,
    datos: { titulo: 'Revisar catálogo', prioridad: 'media' },
  },
  {
    nombre: 'oportunidad',
    crear: oportunidadCrearSchema,
    actualizar: oportunidadActualizarSchema,
    datos: { cliente_id: id, etapa_id: id, titulo: 'Venta de prueba' },
  },
] satisfies Array<{
  nombre: string;
  crear: z.ZodType;
  actualizar: z.ZodType;
  datos: Record<string, unknown>;
}>;

describe('entidades de CRM y catálogo', () => {
  it.each(entidades)(
    'valida el registro completo de $nombre sin campos desconocidos',
    ({ schema, datos }) => {
      expect(schema.safeParse(datos).success).toBe(true);
      expect(schema.safeParse({ ...datos, campo_desconocido: true }).success).toBe(false);
    },
  );

  it('distingue entidades globales, mixtas y de solo agregado', () => {
    expect(
      unidadMedidaSchema.safeParse({
        id,
        clave_sat: null,
        nombre: 'Pieza',
        abreviatura: 'pza',
        empresa_id: empresaId,
      }).success,
    ).toBe(false);
    expect(impuestoSchema.safeParse({ ...impuesto, empresa_id: empresaId }).success).toBe(true);
    expect(clienteSchema.safeParse({ ...cliente, empresa_id: null }).success).toBe(false);
    expect(actividadSchema.safeParse({ ...actividad, eliminado_en: fecha }).success).toBe(false);
    expect(
      movimientoInventarioSchema.safeParse({ ...movimiento, eliminado_en: fecha }).success,
    ).toBe(false);
  });

  it('acepta saldos a favor y existencias negativas sin convertir decimales a number', () => {
    expect(clienteSchema.parse(cliente).saldo_cache).toBe('-0.01');
    expect(productoSchema.parse(producto).precio_venta).toBe('999999999999.99');
    expect(movimientoInventarioSchema.parse(movimiento).cantidad).toBe('-0.001');
  });

  it.each(['abc', '1e3', '1,000.00', '0.001', '-0.01', '1000000000000.00', 12.5, null])(
    'rechaza un precio inválido %s sin lanzar excepciones',
    (precio) => {
      expect(
        productoCrearSchema.safeParse({ ...productoEntrada, precio_venta: precio }).success,
      ).toBe(false);
    },
  );

  it.each(['abc', '0', '-0.000', '0.0001', '1e3', 1])(
    'rechaza cantidades inválidas o nulas %s en movimientos',
    (cantidad) => {
      expect(movimientoInventarioSchema.safeParse({ ...movimiento, cantidad }).success).toBe(false);
    },
  );

  it('valida tasas de IVA y conserva la diferencia entre tasa cero y exento', () => {
    for (const [clave, tasa] of [
      ['iva_16', '0.16'],
      ['iva_8', '0.0800'],
      ['iva_0', '0'],
      ['exento', null],
    ]) {
      expect(impuestoSchema.safeParse({ ...impuesto, clave, tasa }).success).toBe(true);
    }
    for (const tasa of ['16', '0.08', 'abc', '1e-1', '0.16000', 0.16, null]) {
      expect(impuestoSchema.safeParse({ ...impuesto, tasa }).success).toBe(false);
    }
    expect(impuestoSchema.safeParse({ ...impuesto, clave: 'exento', tasa: '0' }).success).toBe(
      false,
    );
    expect(impuestoSchema.safeParse({ ...impuesto, clave: 'iva_0', tasa: null }).success).toBe(
      false,
    );
  });

  it('no permite servicios que controlen inventario', () => {
    expect(productoCrearSchema.safeParse({ ...productoEntrada, tipo: 'servicio' }).success).toBe(
      false,
    );
    expect(
      productoCrearSchema.safeParse({
        ...productoEntrada,
        tipo: 'servicio',
        controla_inventario: false,
      }).success,
    ).toBe(true);
    expect(
      productoActualizarSchema.safeParse({
        version: 2,
        tipo: 'servicio',
        controla_inventario: true,
      }).success,
    ).toBe(false);
    expect(
      productoCrearSchema.safeParse({ ...productoEntrada, stock_minimo: '-0.001' }).success,
    ).toBe(false);
  });

  it('limita probabilidades y conteos de importación', () => {
    expect(
      pipelineEtapaSchema.safeParse({
        ...columnas,
        nombre: 'Prueba',
        tipo: 'abierta',
        orden: 1,
        probabilidad: 101,
      }).success,
    ).toBe(false);
    expect(importacionSchema.safeParse({ ...importacion, filas_error: 3 }).success).toBe(false);
    expect(
      importacionErrorSchema.safeParse({
        ...columnas,
        importacion_id: id,
        fila: 0,
        campo: null,
        mensaje: 'Error de prueba',
      }).success,
    ).toBe(false);
  });
});

describe('conteos completos de importación', () => {
  it.each(['validada', 'aplicada'])('exige clasificar todas las filas en %s', (estado) => {
    expect(importacionSchema.safeParse({ ...importacion, estado, filas_ok: 7 }).success).toBe(
      false,
    );
    expect(importacionSchema.safeParse({ ...importacion, estado }).success).toBe(true);
  });
  it.each(['cargada', 'fallida'])('admite procesamiento incompleto en %s', (estado) => {
    expect(importacionSchema.safeParse({ ...importacion, estado, filas_ok: 7 }).success).toBe(true);
  });
});

describe('entradas estrictas y control de versiones', () => {
  it.each(entradas)(
    'crea y actualiza $nombre sin aceptar metadatos del servidor',
    ({ crear, actualizar, datos }) => {
      expect(crear.safeParse(datos).success).toBe(true);
      expect(actualizar.safeParse({ ...datos, version: 2 }).success).toBe(true);
      expect(actualizar.safeParse(datos).success).toBe(false);
      for (const version of [0, -1, 1.5, '1', null]) {
        expect(actualizar.safeParse({ ...datos, version }).success).toBe(false);
      }
      for (const campo of [
        'id',
        'empresa_id',
        'creado_en',
        'actualizado_en',
        'eliminado_en',
        'creado_por',
        'actualizado_por',
        'saldo_cache',
        'no_existe',
      ]) {
        expect(crear.safeParse({ ...datos, [campo]: id }).success).toBe(false);
        expect(actualizar.safeParse({ ...datos, version: 2, [campo]: id }).success).toBe(false);
      }
      expect(crear.safeParse({ ...datos, version: 1 }).success).toBe(false);
    },
  );

  it('un PATCH no introduce valores por omisión en campos ausentes', () => {
    expect(clienteActualizarSchema.parse({ version: 2, nombre: 'Nombre editado' })).toEqual({
      version: 2,
      nombre: 'Nombre editado',
    });
    expect(productoActualizarSchema.parse({ version: 2, precio_venta: '0.01' })).toEqual({
      version: 2,
      precio_venta: '0.01',
    });
  });

  it('normaliza teléfonos y correo y permite limpiar un dato opcional explícitamente', () => {
    const valor = clienteCrearSchema.parse({
      tipo: 'persona',
      nombre: ' Cliente de prueba ',
      ciclo: 'prospecto',
      correo: 'PRUEBA@EXAMPLE.COM',
      telefono: '(55) 1234-5678',
      whatsapp: '+52 55 1234 5678',
    });
    expect(valor).toMatchObject({
      nombre: 'Cliente de prueba',
      correo: 'prueba@example.com',
      telefono: '+525512345678',
      whatsapp: '+525512345678',
    });
    expect(contactoActualizarSchema.parse({ version: 1, telefono: null })).toEqual({
      version: 1,
      telefono: null,
    });
    expect(
      contactoCrearSchema.safeParse({
        cliente_id: id,
        nombre: 'Contacto',
        es_principal: false,
        whatsapp: 'javascript:alert(1)',
      }).success,
    ).toBe(false);
  });

  it('rechaza autoría, fechas de estado y origen falsificados', () => {
    expect(
      notaCrearSchema.safeParse({
        cliente_id: id,
        contenido: 'Nota de prueba',
        fijada: false,
        autor_id: id,
      }).success,
    ).toBe(false);
    for (const datos of [
      { completada_en: fecha },
      { origen_tipo: 'cobranza' },
      { origen_id: id },
    ]) {
      expect(tareaActualizarSchema.safeParse({ version: 1, ...datos }).success).toBe(false);
    }
    for (const datos of [
      { bloqueado_en: fecha },
      { anonimizado_en: fecha },
      { aviso_entregado_en: fecha },
      { origen: 'importacion' },
    ]) {
      expect(clienteActualizarSchema.safeParse({ version: 1, ...datos }).success).toBe(false);
    }
    expect(oportunidadActualizarSchema.safeParse({ version: 1, cerrada_en: fecha }).success).toBe(
      false,
    );
  });

  it('rechaza campos vacíos, fechas inexistentes, UUID ajenos a v7 y colores ejecutables', () => {
    expect(
      clienteCrearSchema.safeParse({ tipo: 'persona', nombre: ' ', ciclo: 'prospecto' }).success,
    ).toBe(false);
    expect(
      notaCrearSchema.safeParse({ cliente_id: id, contenido: ' ', fijada: false }).success,
    ).toBe(false);
    expect(
      tareaCrearSchema.safeParse({
        titulo: 'Seguimiento',
        prioridad: 'alta',
        vence_en: '2026-02-30T00:00:00Z',
      }).success,
    ).toBe(false);
    expect(
      direccionCrearSchema.safeParse({
        cliente_id: '00000000-0000-4000-8000-000000000001',
        tipo: 'entrega',
        calle: 'Calle de prueba',
      }).success,
    ).toBe(false);
    expect(
      etiquetaCrearSchema.safeParse({ nombre: 'Prueba', color: 'url(javascript:alert(1))' })
        .success,
    ).toBe(false);
  });
});
