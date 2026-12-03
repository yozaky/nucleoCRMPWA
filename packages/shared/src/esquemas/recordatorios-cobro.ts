import { z } from 'zod';
import {
  idSchema,
  importeSchema,
  monedaNegocioSchema,
  nombreSchema,
  zonaHorariaSchema,
} from './base.js';
import {
  configCobranzaSchema,
  configCobranzaActualizarSchema,
  recordatorioCobroSchema,
} from './ventas.js';
import { fechaPagoSchema } from './pagos.js';
import { paginacionSchema } from './transversales.js';

/** Un arreglo vacío suspende la generación; las fechas se comparan en el calendario local. */
export const diasAvisoCobroSchema = z
  .array(z.int().min(-365).max(365))
  .max(32)
  .refine((d) => new Set(d).size === d.length, 'No repitas los días de recordatorio.');
export const configuracionCobranzaEntradaSchema = configCobranzaActualizarSchema.extend({
  dias_recordatorio: diasAvisoCobroSchema,
});
export const configuracionCobranzaRespuestaSchema = configCobranzaSchema.extend({
  dias_recordatorio: diasAvisoCobroSchema,
  zona_horaria: zonaHorariaSchema,
});
export const recordatoriosCobroConsultaSchema = paginacionSchema.extend({
  cursor: idSchema.optional(),
  fecha: fechaPagoSchema.optional(),
  estado: recordatorioCobroSchema.shape.estado.optional(),
});
export const recordatorioCobroRespuestaSchema = recordatorioCobroSchema.extend({
  cliente_nombre: nombreSchema,
  nota_folio: z.string().min(1).max(40),
  saldo: importeSchema,
  moneda: monedaNegocioSchema.optional(),
  fecha_vencimiento: fechaPagoSchema,
  mensaje_sugerido: z.string().min(1).max(10000),
  enlace_whatsapp: z.url().startsWith('https://wa.me/').nullable(),
});
export const recordatoriosCobroListaSchema = z.strictObject({
  fecha: fechaPagoSchema,
  datos: z.array(recordatorioCobroRespuestaSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export type ConfiguracionCobranzaEntrada = z.infer<typeof configuracionCobranzaEntradaSchema>;
export type RecordatoriosCobroConsulta = z.infer<typeof recordatoriosCobroConsultaSchema>;
