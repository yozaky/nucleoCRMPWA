import { z } from 'zod';
import { pedidoCrearEntradaSchema } from './pedidos.js';
import { operacionPushSchema } from './transversales.js';

/** Cabecera y partidas se guardan juntas; los surtidos son comandos en línea. */
export const MAX_BYTES_CAPTURA_PEDIDO = 128 * 1024;
export const pedidoDatosOperacionSchema = z
  .strictObject({ captura: pedidoCrearEntradaSchema })
  .refine(
    (d) => new TextEncoder().encode(JSON.stringify(d)).byteLength <= MAX_BYTES_CAPTURA_PEDIDO,
    'El pedido ocupa demasiado espacio. Reduce el texto o las partidas antes de guardar.',
  );
export const pedidoOperacionSyncSchema = z
  .strictObject({
    ...operacionPushSchema.shape,
    entidad: z.literal('pedido'),
    tipo: z.enum(['pedido.crear', 'pedido.actualizar']),
    datos: pedidoDatosOperacionSchema,
  })
  .refine(
    (op) => (op.tipo === 'pedido.crear') === (op.base_version === null),
    'Crear requiere una versión de origen vacía; editar requiere la versión conocida.',
  );
export type PedidoOperacionSync = z.infer<typeof pedidoOperacionSyncSchema>;
