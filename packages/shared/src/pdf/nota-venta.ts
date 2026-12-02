import { z } from 'zod';
import { Decimal } from 'decimal.js';
import { notaVentaSchema } from '../esquemas/ventas.js';
import { monedaNegocioSchema } from '../esquemas/base.js';
import { contactoPdfSchema, partidaPdfSchema, validarImportesPdf } from './datos.js';
import { plantillaVentaPdf, fechaPdf } from './plantilla-venta.js';
export const notaVentaPdfEntradaSchema = z
  .strictObject({
    empresa: contactoPdfSchema,
    cliente: contactoPdfSchema.pick({ nombre: true, razon_social: true, rfc: true }),
    nota_venta: notaVentaSchema
      .pick({
        folio: true,
        estado: true,
        condicion_pago: true,
        fecha_emision: true,
        fecha_vencimiento: true,
        subtotal: true,
        impuestos_total: true,
        descuento_total: true,
        total: true,
        total_pagado: true,
        saldo: true,
        estatus_cobro: true,
      })
      .extend({ moneda: monedaNegocioSchema.optional() }),
    partidas: z.array(partidaPdfSchema).min(1).max(100),
  })
  .superRefine((d, c) => {
    validarImportesPdf({ partidas: d.partidas, documento: d.nota_venta }, c, 'nota_venta');
    const n = d.nota_venta;
    if (n.estado === 'emitida') {
      if (!n.fecha_vencimiento || !new Decimal(n.total_pagado).plus(n.saldo).eq(n.total))
        c.addIssue({
          code: 'custom',
          path: ['nota_venta', 'saldo'],
          message: 'El saldo y los pagos no coinciden con el total emitido.',
        });
      const saldo = new Decimal(n.saldo),
        pagado = new Decimal(n.total_pagado);
      if (
        (n.estatus_cobro === 'pagada' && !saldo.isZero()) ||
        (n.estatus_cobro !== 'pagada' && saldo.isZero()) ||
        (n.estatus_cobro === 'parcial' && pagado.isZero()) ||
        (n.estatus_cobro === 'pendiente' && !pagado.isZero())
      )
        c.addIssue({
          code: 'custom',
          path: ['nota_venta', 'estatus_cobro'],
          message: 'El estado de cobro no coincide con el saldo.',
        });
    } else if (!new Decimal(n.saldo).isZero() || !new Decimal(n.total_pagado).isZero())
      c.addIssue({
        code: 'custom',
        path: ['nota_venta', 'saldo'],
        message: 'Un borrador o una nota cancelada no tiene saldo exigible.',
      });
  });
export type NotaVentaPdfEntrada = z.infer<typeof notaVentaPdfEntradaSchema>;
const estados = { borrador: 'Borrador', emitida: 'Emitida', cancelada: 'Cancelada' } as const;
const cobros = {
  pendiente: 'Pendiente',
  parcial: 'Parcial',
  pagada: 'Pagada',
  vencida: 'Vencida',
} as const;
export function plantillaNotaVentaPdf(entrada: NotaVentaPdfEntrada, copiaLocal = false) {
  const d = notaVentaPdfEntradaSchema.parse(entrada),
    n = d.nota_venta;
  return plantillaVentaPdf(
    {
      empresa: d.empresa,
      cliente: d.cliente,
      partidas: d.partidas,
      cotizacion: {
        ...n,
        estado: 'borrador',
        moneda: n.moneda ?? 'MXN',
        vigencia_hasta: null,
        condiciones: null,
      },
    },
    {
      titulo: 'Nota de venta',
      estado: estados[n.estado],
      fechaSecundaria: n.fecha_vencimiento
        ? 'Vencimiento: ' + fechaPdf(n.fecha_vencimiento)
        : 'Vencimiento: al emitir',
      aviso:
        [
          copiaLocal
            ? 'Copia guardada en este dispositivo. Sincroniza para comprobar cambios posteriores.'
            : null,
          n.estado === 'borrador'
            ? 'Borrador. No acredita una venta emitida.'
            : n.estado === 'cancelada'
              ? 'Nota de venta cancelada. Sin saldo exigible.'
              : null,
        ]
          .filter(Boolean)
          .join(' ') || null,
      resumen:
        n.estado === 'emitida'
          ? [
              { etiqueta: 'Pagado', importe: n.total_pagado },
              { etiqueta: 'Saldo', importe: n.saldo },
            ]
          : [],
      detalles: [
        n.condicion_pago === 'credito'
          ? 'Condición de pago: crédito'
          : 'Condición de pago: contado',
        ...(n.estado === 'emitida' ? ['Cobro: ' + cobros[n.estatus_cobro]] : []),
        'Documento comercial. No es una factura fiscal.',
      ],
    },
  );
}
