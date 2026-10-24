import { z } from 'zod';
import { ESTADOS_COTIZACION } from '../constantes.js';
import { idSchema } from './base.js';
import { paginacionSchema } from './transversales.js';
import {
  cotizacionCrearSchema,
  cotizacionActualizarSchema,
  cotizacionSchema,
  cotizacionPartidaCrearSchema,
  cotizacionPartidaSchema,
  validarDocumento,
} from './ventas.js';
const partidas = z
  .array(
    cotizacionPartidaCrearSchema
      .omit({ id: true })
      .refine((e) => !e.exento || /^0(?:\.0+)?$/.test(e.tasa_impuesto), {
        message: 'Una partida exenta debe tener tasa cero.',
        path: ['tasa_impuesto'],
      }),
  )
  .min(1)
  .max(100);
function comprobar(
  e: {
    fecha_emision?: string | undefined;
    vigencia_hasta?: string | null | undefined;
    partidas?: { orden: number }[] | undefined;
  },
  c: z.RefinementCtx,
) {
  for (const [campo, fecha] of [
    ['fecha_emision', e.fecha_emision],
    ['vigencia_hasta', e.vigencia_hasta],
  ] as const)
    if (fecha?.startsWith('0000-'))
      c.addIssue({
        code: 'custom',
        path: [campo],
        message: 'Usa una fecha válida a partir del año 1.',
      });
  if (e.fecha_emision && e.vigencia_hasta && e.vigencia_hasta < e.fecha_emision)
    c.addIssue({
      code: 'custom',
      path: ['vigencia_hasta'],
      message: 'La vigencia debe ser igual o posterior a la fecha de emisión.',
    });
  if (e.partidas && new Set(e.partidas.map((p) => p.orden)).size !== e.partidas.length)
    c.addIssue({
      code: 'custom',
      path: ['partidas'],
      message: 'No repitas el orden de las partidas.',
    });
}
// Se reconstruye la forma antes de omitir id para conservar refinamientos explícitos en Zod 4.
export const cotizacionCrearEntradaSchema = z
  .strictObject({ ...cotizacionCrearSchema.shape, partidas })
  .omit({ id: true })
  .superRefine(validarDocumento)
  .superRefine(comprobar);
export const cotizacionActualizarEntradaSchema = z
  .strictObject({ ...cotizacionActualizarSchema.shape, partidas: partidas.optional() })
  .superRefine(validarDocumento)
  .superRefine(comprobar)
  .refine(
    (e) => Object.entries(e).some(([k, v]) => k !== 'version' && v !== undefined),
    'Indica al menos un cambio.',
  );
export const cotizacionesConsultaSchema = paginacionSchema.extend({
  cursor: idSchema.optional(),
  cliente_id: idSchema.optional(),
  estado: z.enum(ESTADOS_COTIZACION).optional(),
});
export const cotizacionResumenSchema = cotizacionSchema.extend({
  cliente_nombre: z.string().trim().min(1).max(300),
});
export const cotizacionesListaSchema = z.strictObject({
  datos: z.array(cotizacionResumenSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export const cotizacionDetalleSchema = z.strictObject({
  nota_venta_id: idSchema.nullable().default(null),
  cotizacion: cotizacionSchema,
  cliente_nombre: z.string().trim().min(1).max(300),
  partidas: z.array(cotizacionPartidaSchema).max(100),
});
export type CotizacionCrearEntrada = z.infer<typeof cotizacionCrearEntradaSchema>;
export type CotizacionActualizarEntrada = z.infer<typeof cotizacionActualizarEntradaSchema>;
export type CotizacionesConsulta = z.infer<typeof cotizacionesConsultaSchema>;
export type CotizacionResumen = z.infer<typeof cotizacionResumenSchema>;
export type CotizacionDetalle = z.infer<typeof cotizacionDetalleSchema>;

export const cotizacionWhatsappSchema = z.discriminatedUnion('estado', [
  z.strictObject({
    estado: z.literal('disponible'),
    enlace_whatsapp: z.url().startsWith('https://wa.me/'),
    texto: z.string().min(1).max(10000),
  }),
  z.strictObject({ estado: z.enum(['sin_consentimiento', 'sin_numero', 'numero_invalido']) }),
]);
export type CotizacionWhatsapp = z.infer<typeof cotizacionWhatsappSchema>;
