import { z } from 'zod';
import { cotizacionCrearEntradaSchema } from '../esquemas/cotizaciones.js';
import { idSchema } from '../esquemas/base.js';
import { calcularPartida, calcularTotales } from '../dinero.js';
import { contactoPdfSchema } from './datos.js';
import { cotizacionPdfEntradaSchema } from './cotizacion.js';
import { plantillaVentaPdf, fechaPdf } from './plantilla-venta.js';
export const cotizacionCapturaPdfSchema = z
  .strictObject({
    captura: cotizacionCrearEntradaSchema,
    empresa: contactoPdfSchema.pick({ nombre: true }),
    cliente: z.strictObject({ id: idSchema, nombre: contactoPdfSchema.shape.nombre }),
    persistida: z.boolean().optional(),
  })
  .refine((d) => d.captura.cliente_id === d.cliente.id, {
    path: ['cliente', 'id'],
    message: 'El nombre debe corresponder al cliente de la captura.',
  });
export type CotizacionCapturaPdf = z.infer<typeof cotizacionCapturaPdfSchema>;
/** Solo proyecta la captura actual: no guarda ni asigna identificadores o folios oficiales. */
export function cotizacionCapturaParaPdf(entrada: CotizacionCapturaPdf) {
  const d = cotizacionCapturaPdfSchema.parse(entrada),
    e = d.captura;
  const partidas = e.partidas.map((p) => {
    const { descuento_monto, ...calculada } = calcularPartida(p);
    void descuento_monto;
    return { ...calculada, descripcion: p.descripcion, unidad: p.unidad };
  });
  return cotizacionPdfEntradaSchema.parse({
    empresa: d.empresa,
    cliente: { nombre: d.cliente.nombre },
    cotizacion: {
      folio: 'Borrador local',
      estado: 'borrador',
      fecha_emision: e.fecha_emision,
      vigencia_hasta: e.vigencia_hasta ?? null,
      moneda: e.moneda ?? 'MXN',
      condiciones: e.condiciones ?? null,
      ...calcularTotales(partidas),
    },
    partidas,
  });
}
export function plantillaCotizacionCapturaPdf(entrada: CotizacionCapturaPdf) {
  const d = cotizacionCapturaParaPdf(entrada),
    c = d.cotizacion;
  return plantillaVentaPdf(d, {
    titulo: 'Cotización',
    estado: 'Borrador local',
    fechaSecundaria: c.vigencia_hasta
      ? 'Vigencia: ' + fechaPdf(c.vigencia_hasta)
      : 'Vigencia: sin fecha indicada',
    aviso: entrada.persistida
      ? 'Borrador guardado en este dispositivo. Esta copia local no muestra el folio oficial.'
      : 'Borrador local sin guardar. No tiene folio oficial.',
  });
}
