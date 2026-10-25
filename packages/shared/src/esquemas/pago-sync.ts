import { z } from 'zod';
import { pagoDetalleSchema, pagoRespuestaSchema } from './pagos.js';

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
