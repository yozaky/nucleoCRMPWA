import { z } from 'zod';
import { cotizacionSchema } from '../esquemas/ventas.js';
import { contactoPdfSchema, partidaPdfSchema, validarImportesPdf } from './datos.js';
import { plantillaVentaPdf, fechaPdf } from './plantilla-venta.js';
/** Proyección para compartir con el cliente: excluye costos, notas internas e identificadores. */
export const cotizacionPdfEntradaSchema = z
  .strictObject({
    empresa: contactoPdfSchema,
    cliente: contactoPdfSchema.pick({ nombre: true, razon_social: true, rfc: true }),
    cotizacion: cotizacionSchema.pick({
      folio: true,
      estado: true,
      fecha_emision: true,
      vigencia_hasta: true,
      moneda: true,
      condiciones: true,
      subtotal: true,
      impuestos_total: true,
      descuento_total: true,
      total: true,
    }),
    partidas: z.array(partidaPdfSchema).min(1).max(100),
  })
  .superRefine((d, c) =>
    validarImportesPdf({ partidas: d.partidas, documento: d.cotizacion }, c, 'cotizacion'),
  );
export type CotizacionPdfEntrada = z.infer<typeof cotizacionPdfEntradaSchema>;

const estados = {
  borrador: 'Borrador',
  enviada: 'Enviada',
  aceptada: 'Aceptada',
  rechazada: 'Rechazada',
  vencida: 'Vencida',
  convertida: 'Convertida',
} as const;
export function plantillaCotizacionPdf(entrada: CotizacionPdfEntrada) {
  const d = cotizacionPdfEntradaSchema.parse(entrada),
    c = d.cotizacion;
  return plantillaVentaPdf(d, {
    titulo: 'Cotización',
    estado: estados[c.estado],
    fechaSecundaria: c.vigencia_hasta
      ? 'Vigencia: ' + fechaPdf(c.vigencia_hasta)
      : 'Vigencia: sin fecha indicada',
    aviso:
      c.estado === 'borrador'
        ? 'Borrador. Revisa los datos antes de compartir la cotización.'
        : null,
  });
}
