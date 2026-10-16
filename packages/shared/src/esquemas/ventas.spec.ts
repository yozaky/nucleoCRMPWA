import { describe, expect, it } from 'vitest';
import { calcularTotales } from '../dinero.js';
import {
  configCobranzaActualizarSchema,
  configCobranzaSchema,
  cotizacionActualizarSchema,
  cotizacionConvertirEntradaSchema,
  cotizacionCrearSchema,
  cotizacionPartidaCrearSchema,
  cotizacionPartidaSchema,
  cotizacionSchema,
  metodoPagoSchema,
  notaVentaActualizarSchema,
  notaVentaCancelarEntradaSchema,
  notaVentaCrearSchema,
  notaVentaEmitirEntradaSchema,
  notaVentaPartidaCrearSchema,
  notaVentaPartidaSchema,
  notaVentaSchema,
  pagoAplicacionSchema,
  pagoCancelarEntradaSchema,
  pagoCrearSchema,
  pagoSchema,
  pedidoActualizarSchema,
  pedidoCrearSchema,
  pedidoPartidaSchema,
  pedidoSchema,
  pedidoSurtirEntradaSchema,
  recordatorioCobroSchema,
  serieFolioSchema,
} from './ventas.js';

const id = '0199e686-0000-7000-8000-000000000001';
const otroId = '0199e686-0000-7000-8000-000000000002';
const tercerId = '0199e686-0000-7000-8000-000000000003';
const comunes = {
  id,
  empresa_id: otroId,
  creado_en: '2026-10-15T12:00:00Z',
  actualizado_en: '2026-10-15T12:00:00Z',
  creado_por: null,
  actualizado_por: null,
  version: 1,
};
const entidad = { ...comunes, eliminado_en: null };
const partida = {
  descripcion: 'Producto de prueba',
  unidad: 'pieza',
  cantidad: '1.000',
  precio_unitario: '100.00',
  precio_incluye_iva: false,
  descuento_pct: '0.0000',
  tasa_impuesto: '0.1600',
};
const partidaPersistida = {
  ...entidad,
  ...partida,
  producto_id: null,
  impuesto_id: null,
  importe: '100.00',
  impuesto_monto: '16.00',
  total_partida: '116.00',
};
const documentoPersistido = {
  ...entidad,
  folio: 'COT-000001',
  folio_local: null,
  cliente_id: id,
  vendedor_id: null,
  subtotal: '100.00',
  descuento_total: '0.00',
  impuestos_total: '16.00',
  total: '116.00',
};
const cotizacion = {
  cliente_id: id,
  fecha_emision: '2026-10-15',
  partidas: [{ ...partida, orden: 0 }],
};
const pedido = {
  cliente_id: id,
  fecha_pedido: '2026-10-15',
  partidas: [partida],
};
const nota = {
  cliente_id: id,
  fecha_emision: '2026-10-15',
  condicion_pago: 'contado',
  partidas: [partida],
};
const pago = {
  cliente_id: id,
  metodo_clave: 'efectivo',
  fecha_pago: '2026-10-15',
  monto: '0.30',
  aplicaciones: [
    { nota_venta_id: id, monto_aplicado: '0.10' },
    { nota_venta_id: otroId, monto_aplicado: '0.20' },
  ],
};
const pagoPersistido = {
  ...entidad,
  cliente_id: id,
  metodo_clave: 'efectivo',
  fecha_pago: '2026-10-15',
  monto: '100.00',
  monto_aplicado: '75.00',
  folio_recibo: 'REC-000001',
  referencia: null,
  comprobante_archivo_id: null,
  estado: 'aplicado',
  clave_idempotencia: 'pago-sintetico-0001',
  registrado_por: null,
  cancelado_en: null,
  motivo_cancelacion: null,
};

describe('entidades de ventas y cobranza', () => {
  it('valida las doce tablas con sus campos históricos', () => {
    const entidades = [
      serieFolioSchema.safeParse({
        ...entidad,
        tipo_documento: 'cotizacion',
        prefijo: 'COT-',
        ultimo_numero: '42',
      }),
      cotizacionSchema.safeParse({
        ...documentoPersistido,
        oportunidad_id: null,
        estado: 'borrador',
        fecha_emision: '2026-10-15',
        vigencia_hasta: null,
        moneda: 'MXN',
        condiciones: null,
        notas_internas: null,
        pdf_archivo_id: null,
        enviada_en: null,
        aceptada_en: null,
      }),
      cotizacionPartidaSchema.safeParse({ ...partidaPersistida, cotizacion_id: id, orden: 0 }),
      pedidoSchema.safeParse({
        ...documentoPersistido,
        folio: 'PED-000001',
        cotizacion_id: null,
        direccion_entrega_id: null,
        estado: 'borrador',
        fecha_pedido: '2026-10-15',
        entrega_estimada: null,
        notas: null,
      }),
      pedidoPartidaSchema.safeParse({
        ...partidaPersistida,
        pedido_id: id,
        cotizacion_partida_id: null,
        cantidad_surtida: '0.000',
      }),
      notaVentaSchema.safeParse({
        ...documentoPersistido,
        folio: 'NV-000001',
        pedido_id: null,
        cotizacion_id: null,
        almacen_id: null,
        estado: 'emitida',
        condicion_pago: 'credito',
        fecha_emision: '2026-10-15',
        fecha_vencimiento: '2026-11-14',
        total_pagado: '0.00',
        saldo: '116.00',
        estatus_cobro: 'pendiente',
        cancelada_en: null,
        motivo_cancelacion: null,
        cfdi_estado: 'sin_factura',
      }),
      notaVentaPartidaSchema.safeParse({
        ...partidaPersistida,
        nota_venta_id: id,
        costo_unitario: '50.00',
      }),
      metodoPagoSchema.safeParse({ clave: 'efectivo', nombre: 'Efectivo', codigo_sat: '01' }),
      pagoSchema.safeParse(pagoPersistido),
      pagoAplicacionSchema.safeParse({
        ...comunes,
        pago_id: id,
        nota_venta_id: otroId,
        monto_aplicado: '75.00',
      }),
      recordatorioCobroSchema.safeParse({
        ...entidad,
        nota_venta_id: id,
        cliente_id: otroId,
        destinatario_id: null,
        programado_para: '2026-10-15',
        tipo: 'vence_hoy',
        canal: 'whatsapp_manual',
        estado: 'pendiente',
        mensaje_sugerido: null,
        atendido_en: null,
      }),
      configCobranzaSchema.safeParse({
        ...entidad,
        dias_recordatorio: [-3, 0, 3, 7, 15],
        notificar_push: true,
        hora_aviso: '09:00:00',
      }),
    ];
    for (const resultado of entidades)
      expect(resultado.success, JSON.stringify(resultado.error)).toBe(true);
  });

  it('protege las aplicaciones de pago de borrado lógico', () => {
    const aplicacion = { ...comunes, pago_id: id, nota_venta_id: otroId, monto_aplicado: '1.00' };
    expect(pagoAplicacionSchema.safeParse({ ...aplicacion, eliminado_en: null }).success).toBe(
      false,
    );
    expect(pagoAplicacionSchema.safeParse({ ...aplicacion, monto_aplicado: '0.00' }).success).toBe(
      false,
    );
  });

  it('rechaza un surtido mayor a la partida y monto aplicado mayor al pago', () => {
    const persistida = {
      ...partidaPersistida,
      pedido_id: id,
      cotizacion_partida_id: null,
      cantidad_surtida: '1.001',
    };
    expect(pedidoPartidaSchema.safeParse(persistida).success).toBe(false);
    expect(
      pedidoPartidaSchema.safeParse({ ...persistida, cantidad_surtida: '1.000' }).success,
    ).toBe(true);
    expect(pagoSchema.safeParse({ ...pagoPersistido, monto_aplicado: '100.01' }).success).toBe(
      false,
    );
  });

  it('conserva los folios grandes como texto sin pérdida de precisión', () => {
    const serie = {
      ...entidad,
      tipo_documento: 'recibo',
      prefijo: 'REC-',
      ultimo_numero: '9223372036854775807',
    };
    expect(serieFolioSchema.parse(serie).ultimo_numero).toBe(serie.ultimo_numero);
    expect(
      serieFolioSchema.safeParse({ ...serie, ultimo_numero: '9223372036854775808' }).success,
    ).toBe(false);
    expect(serieFolioSchema.safeParse({ ...serie, ultimo_numero: 42 }).success).toBe(false);
  });
});

describe('entradas estrictas de documentos', () => {
  it('acepta creación con identificador local y edición con versión conocida', () => {
    expect(cotizacionCrearSchema.safeParse({ ...cotizacion, id }).success).toBe(true);
    expect(pedidoCrearSchema.safeParse({ ...pedido, id }).success).toBe(true);
    expect(notaVentaCrearSchema.safeParse({ ...nota, id }).success).toBe(true);
    expect(
      cotizacionActualizarSchema.safeParse({ version: 1, condiciones: 'Entrega acordada' }).success,
    ).toBe(true);
    expect(pedidoActualizarSchema.safeParse({ version: 1, entrega_estimada: null }).success).toBe(
      true,
    );
    expect(
      notaVentaActualizarSchema.safeParse({ version: 1, condicion_pago: 'credito' }).success,
    ).toBe(true);
  });

  it.each([
    ['empresa_id', otroId],
    ['total', '0.00'],
    ['subtotal', '0.00'],
    ['descuento_total', '0.00'],
    ['impuestos_total', '0.00'],
    ['estado', 'emitida'],
    ['saldo', '0.00'],
    ['folio', 'NV-000010'],
    ['folio_local', 'Manipulado'],
    ['total_pagado', '100.00'],
    ['creado_por', otroId],
    ['version', 3],
  ])('rechaza el campo de servidor %s en creación', (campo, valor) => {
    expect(cotizacionCrearSchema.safeParse({ ...cotizacion, [campo]: valor }).success).toBe(false);
    expect(pedidoCrearSchema.safeParse({ ...pedido, [campo]: valor }).success).toBe(false);
    expect(notaVentaCrearSchema.safeParse({ ...nota, [campo]: valor }).success).toBe(false);
  });

  it('exige versión real y prohíbe campos de servidor en cada edición', () => {
    for (const esquema of [
      cotizacionActualizarSchema,
      pedidoActualizarSchema,
      notaVentaActualizarSchema,
    ]) {
      for (const invalida of [
        {},
        { version: '1' },
        { version: 0 },
        { version: 1, total: '0.00' },
        { version: 1, empresa_id: otroId },
      ]) {
        expect(esquema.safeParse(invalida).success).toBe(false);
      }
    }
    expect(
      notaVentaCrearSchema.safeParse({ ...nota, fecha_vencimiento: '2026-11-14' }).success,
    ).toBe(false);
    expect(pedidoCrearSchema.safeParse({ ...pedido, cotizacion_id: id }).success).toBe(false);
  });

  it('rechaza importes calculados, costos y vínculos de conversión en las partidas capturadas', () => {
    for (const campo of [
      'importe',
      'impuesto_monto',
      'total_partida',
      'costo_unitario',
      'cantidad_surtida',
      'cotizacion_partida_id',
    ]) {
      expect(notaVentaPartidaCrearSchema.safeParse({ ...partida, [campo]: '1.00' }).success).toBe(
        false,
      );
    }
    expect(notaVentaPartidaCrearSchema.safeParse({ ...partida, exento: true }).success).toBe(false);
  });

  it.each([
    ['cantidad', '0'],
    ['cantidad', '-1'],
    ['cantidad', '1.0001'],
    ['cantidad', 1],
    ['precio_unitario', '1.001'],
    ['precio_unitario', '1e2'],
    ['precio_unitario', 'NaN'],
    ['precio_unitario', 100],
    ['precio_unitario', '01'],
    ['precio_unitario', ' 1'],
    ['descuento_pct', '100.0001'],
    ['descuento_pct', '-1'],
    ['descuento_pct', '0.00001'],
    ['tasa_impuesto', '0.05'],
    ['tasa_impuesto', '0.16000'],
    ['tasa_impuesto', 0.16],
    ['precio_incluye_iva', 'false'],
    ['precio_incluye_iva', 0],
  ])('rechaza %s = %s sin coerción ni excepción inesperada', (campo, valor) => {
    const entrada = { ...cotizacion, partidas: [{ ...partida, orden: 0, [campo]: valor }] };
    expect(cotizacionCrearSchema.safeParse(entrada).success).toBe(false);
  });

  it('admite escalas máximas, precio cero y las tres tasas permitidas', () => {
    for (const tasa of ['0.0000', '0.0800', '0.1600']) {
      expect(
        cotizacionPartidaCrearSchema.safeParse({
          ...partida,
          orden: 0,
          tasa_impuesto: tasa,
          cantidad: '0.001',
          descuento_pct: '100.0000',
          precio_unitario: '0.00',
        }).success,
      ).toBe(true);
    }
    expect(
      cotizacionPartidaCrearSchema.safeParse({
        ...partida,
        orden: 0,
        cantidad: '99999999999.999',
        precio_unitario: '999999999999.99',
      }).success,
    ).toBe(true);
  });

  it('valida el desbordamiento al calcular el total del documento y del descuento', () => {
    const maxima = { ...partida, precio_unitario: '999999999999.99', tasa_impuesto: '0' };
    expect(notaVentaCrearSchema.safeParse({ ...nota, partidas: [maxima] }).success).toBe(true);
    expect(
      notaVentaCrearSchema.safeParse({
        ...nota,
        partidas: [maxima, { ...partida, precio_unitario: '0.01', tasa_impuesto: '0' }],
      }).success,
    ).toBe(false);
    expect(
      notaVentaCrearSchema.safeParse({
        ...nota,
        partidas: [
          { ...maxima, descuento_pct: '100' },
          { ...maxima, descuento_pct: '100' },
        ],
      }).success,
    ).toBe(false);
  });

  it('preserva los datos decimales para el cálculo exacto de centavos', () => {
    const resultado = cotizacionCrearSchema.parse({
      ...cotizacion,
      partidas: [{ ...partida, orden: 0, cantidad: '0.5', precio_unitario: '0.13' }],
    });
    expect(calcularTotales(resultado.partidas)).toEqual({
      subtotal: '0.07',
      impuestos_total: '0.01',
      total: '0.08',
      descuento_total: '0.00',
    });
  });

  it('no permite documentos vacíos ni identificadores repetidos', () => {
    expect(pedidoCrearSchema.safeParse({ ...pedido, partidas: [] }).success).toBe(false);
    expect(
      pedidoCrearSchema.safeParse({
        ...pedido,
        partidas: [
          { ...partida, id },
          { ...partida, id },
        ],
      }).success,
    ).toBe(false);
  });

  it('valida fechas reales e impide que números se conviertan a fechas', () => {
    for (const fecha of ['2026-02-30', '15/10/2026', 20261015, null]) {
      expect(cotizacionCrearSchema.safeParse({ ...cotizacion, fecha_emision: fecha }).success).toBe(
        false,
      );
    }
  });
});

describe('pagos y operaciones de documentos', () => {
  it('suma aplicaciones con Decimal y permite saldo a favor', () => {
    expect(pagoCrearSchema.safeParse(pago).success).toBe(true);
    expect(pagoCrearSchema.safeParse({ ...pago, monto: '1.00' }).success).toBe(true);
    expect(pagoCrearSchema.safeParse({ ...pago, aplicaciones: [] }).success).toBe(true);
    expect(pagoCrearSchema.safeParse({ ...pago, monto: '0.29' }).success).toBe(false);
  });

  it('admite un pago para tres notas sin aproximaciones de centavos', () => {
    const entrada = {
      ...pago,
      monto: '999999999999.99',
      aplicaciones: [
        { nota_venta_id: id, monto_aplicado: '333333333333.33' },
        { nota_venta_id: otroId, monto_aplicado: '333333333333.33' },
        { nota_venta_id: tercerId, monto_aplicado: '333333333333.33' },
      ],
    };
    expect(pagoCrearSchema.safeParse(entrada).success).toBe(true);
    expect(pagoCrearSchema.safeParse({ ...entrada, monto: '999999999999.98' }).success).toBe(false);
  });

  it('rechaza aplicaciones cero, negativas o repetidas y monto inválido sin lanzar', () => {
    for (const monto of ['0', '-1', 'no es decimal', '1.001', 1, null]) {
      expect(pagoCrearSchema.safeParse({ ...pago, monto }).success).toBe(false);
      expect(
        pagoCrearSchema.safeParse({
          ...pago,
          aplicaciones: [{ nota_venta_id: id, monto_aplicado: monto }],
        }).success,
      ).toBe(false);
      expect(pagoSchema.safeParse({ ...pagoPersistido, monto_aplicado: monto }).success).toBe(
        monto === '0',
      );
    }
    expect(
      pagoCrearSchema.safeParse({
        ...pago,
        aplicaciones: [
          { nota_venta_id: id, monto_aplicado: '0.10' },
          { nota_venta_id: id, monto_aplicado: '0.20' },
        ],
      }).success,
    ).toBe(false);
  });

  it.each([
    'empresa_id',
    'monto_aplicado',
    'folio_recibo',
    'registrado_por',
    'estado',
    'clave_idempotencia',
  ])('rechaza %s enviado en el cuerpo del pago', (campo) => {
    expect(pagoCrearSchema.safeParse({ ...pago, [campo]: 'manipulado' }).success).toBe(false);
  });

  it('requiere versión para emitir y convertir, sin aceptar estado ni partidas recapturadas', () => {
    expect(notaVentaEmitirEntradaSchema.safeParse({ version: 1 }).success).toBe(true);
    expect(notaVentaEmitirEntradaSchema.safeParse({}).success).toBe(false);
    expect(notaVentaEmitirEntradaSchema.safeParse({ version: 1, estado: 'emitida' }).success).toBe(
      false,
    );
    expect(
      cotizacionConvertirEntradaSchema.safeParse({ version: 1, destino: 'pedido' }).success,
    ).toBe(true);
    expect(
      cotizacionConvertirEntradaSchema.safeParse({
        version: 1,
        destino: 'nota_venta',
        partidas: [partida],
      }).success,
    ).toBe(false);
  });

  it('exige un motivo no vacío y versión al cancelar pagos o notas', () => {
    for (const esquema of [notaVentaCancelarEntradaSchema, pagoCancelarEntradaSchema]) {
      expect(
        esquema.safeParse({ version: 1, motivo_cancelacion: 'Captura duplicada' }).success,
      ).toBe(true);
      expect(esquema.safeParse({ version: 1, motivo_cancelacion: '   ' }).success).toBe(false);
      expect(esquema.safeParse({ motivo_cancelacion: 'Captura duplicada' }).success).toBe(false);
    }
  });

  it('valida un surtido parcial positivo y prohíbe repetir la partida', () => {
    const surtido = { version: 1, partidas: [{ pedido_partida_id: id, cantidad: '0.001' }] };
    expect(pedidoSurtirEntradaSchema.safeParse(surtido).success).toBe(true);
    expect(
      pedidoSurtirEntradaSchema.safeParse({
        ...surtido,
        partidas: [{ pedido_partida_id: id, cantidad: '0' }],
      }).success,
    ).toBe(false);
    expect(
      pedidoSurtirEntradaSchema.safeParse({
        ...surtido,
        partidas: [...surtido.partidas, ...surtido.partidas],
      }).success,
    ).toBe(false);
  });

  it('valida la hora, días únicos y booleanos reales de cobranza', () => {
    const configuracion = {
      version: 1,
      dias_recordatorio: [-3, 0, 3, 7, 15],
      notificar_push: true,
      hora_aviso: '09:00:00',
    };
    expect(configCobranzaActualizarSchema.safeParse(configuracion).success).toBe(true);
    expect(
      configCobranzaActualizarSchema.safeParse({ ...configuracion, dias_recordatorio: [] }).success,
    ).toBe(true);
    expect(
      configCobranzaActualizarSchema.safeParse({ ...configuracion, dias_recordatorio: [0, 0] })
        .success,
    ).toBe(false);
    expect(
      configCobranzaActualizarSchema.safeParse({ ...configuracion, dias_recordatorio: ['3'] })
        .success,
    ).toBe(false);
    for (const dia of [-2_147_483_649, 2_147_483_648]) {
      expect(
        configCobranzaActualizarSchema.safeParse({ ...configuracion, dias_recordatorio: [dia] })
          .success,
      ).toBe(false);
    }
    expect(
      configCobranzaActualizarSchema.safeParse({ ...configuracion, notificar_push: 'false' })
        .success,
    ).toBe(false);
    expect(
      configCobranzaActualizarSchema.safeParse({ ...configuracion, hora_aviso: '24:00:00' })
        .success,
    ).toBe(false);
  });
});
