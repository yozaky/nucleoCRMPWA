import { z } from 'zod';
import { operacionPushSchema } from './transversales.js';
import { cotizacionCrearEntradaSchema } from './cotizaciones.js';

/** Un borrador se envía completo: no se sincronizan partidas sueltas. */
export const cotizacionDatosOperacionSchema = z.strictObject({
  captura: cotizacionCrearEntradaSchema,
});
export const cotizacionOperacionSyncSchema = z
  .strictObject({
    ...operacionPushSchema.shape,
    entidad: z.literal('cotizacion'),
    tipo: z.enum(['cotizacion.crear', 'cotizacion.actualizar']),
    datos: cotizacionDatosOperacionSchema,
  })
  .refine(
    (op) => (op.tipo === 'cotizacion.crear') === (op.base_version === null),
    'Crear requiere una versión de origen vacía; editar requiere la versión conocida.',
  );
export type CotizacionOperacionSync = z.infer<typeof cotizacionOperacionSyncSchema>;
