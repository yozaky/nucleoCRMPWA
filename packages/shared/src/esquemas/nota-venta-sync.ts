import { z } from 'zod';
import { notaVentaCrearEntradaSchema } from './notas-venta.js';
import { operacionPushSchema } from './transversales.js';

/** Solo captura borradores; la emisión y sus efectos conservan sus comandos. */
export const MAX_BYTES_CAPTURA_NOTA_VENTA = 128 * 1024;
export const notaVentaDatosOperacionSchema = z
  .strictObject({ captura: notaVentaCrearEntradaSchema })
  .refine(
    (d) => new TextEncoder().encode(JSON.stringify(d)).byteLength <= MAX_BYTES_CAPTURA_NOTA_VENTA,
    'La nota de venta ocupa demasiado espacio. Reduce el texto o las partidas antes de guardar.',
  );
export const notaVentaOperacionSyncSchema = z
  .strictObject({
    ...operacionPushSchema.shape,
    entidad: z.literal('nota_venta'),
    tipo: z.enum(['nota_venta.crear', 'nota_venta.actualizar']),
    datos: notaVentaDatosOperacionSchema,
  })
  .refine(
    (op) => (op.tipo === 'nota_venta.crear') === (op.base_version === null),
    'Crear requiere una versión de origen vacía; editar requiere la versión conocida.',
  );
export type NotaVentaOperacionSync = z.infer<typeof notaVentaOperacionSyncSchema>;
