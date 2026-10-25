import { z } from 'zod';
import { pagoDetalleSchema, pagoRespuestaSchema } from './pagos.js';
import { pagoRegistrarEntradaSchema, pagoCancelarComandoSchema } from './pagos.js';
import { operacionPushSchema } from './transversales.js';

/** El identificador local también identifica el recibo oficial; no se editan importes. */
export const pagoOperacionSyncSchema = z.discriminatedUnion('tipo', [
  z.strictObject({
    ...operacionPushSchema.shape,
    entidad: z.literal('pago'),
    tipo: z.literal('pago.registrar'),
    base_version: z.null(),
    datos: z.strictObject({ captura: pagoRegistrarEntradaSchema }),
  }),
  z.strictObject({
    ...operacionPushSchema.shape,
    entidad: z.literal('pago'),
    tipo: z.literal('pago.cancelar'),
    base_version: pagoCancelarComandoSchema.shape.version,
    datos: pagoCancelarComandoSchema.omit({ version: true }),
  }),
]);
export type PagoOperacionSync = z.infer<typeof pagoOperacionSyncSchema>;

/** Recibo completo para consulta local; las claves de idempotencia nunca se descargan. */
export const pagoCopiaSyncSchema = z
  .strictObject({
    ...pagoRespuestaSchema.shape,
    aplicaciones: pagoDetalleSchema.shape.aplicaciones,
  })
  .superRefine((copia, contexto) => {
    const { aplicaciones, ...pago } = copia;
    const detalle = pagoDetalleSchema.safeParse({ pago, aplicaciones });
    if (!detalle.success)
      for (const issue of detalle.error.issues)
        contexto.addIssue({
          code: 'custom',
          path: issue.path[0] === 'pago' ? issue.path.slice(1) : issue.path,
          message: issue.message,
        });
    if (copia.eliminado_en !== null)
      contexto.addIssue({
        code: 'custom',
        path: ['eliminado_en'],
        message: 'Un pago retirado se comunica como borrado.',
      });
    if (new Set(aplicaciones.map((a) => a.id)).size !== aplicaciones.length)
      contexto.addIssue({
        code: 'custom',
        path: ['aplicaciones'],
        message: 'Cada aplicación debe tener un identificador distinto.',
      });
  });
export type PagoCopiaSync = z.infer<typeof pagoCopiaSyncSchema>;
