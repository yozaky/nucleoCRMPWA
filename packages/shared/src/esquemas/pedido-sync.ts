import { z } from 'zod';
import { pedidoCrearEntradaSchema, pedidoResumenSchema } from './pedidos.js';
import { operacionPushSchema } from './transversales.js';
import { pedidoPartidaSchema } from './ventas.js';
import { idSchema } from './base.js';
import { calcularPartida, calcularTotales } from '../dinero.js';
import { cantidadPendientePedido } from '../surtido.js';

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

/** Una descarga reúne los precios históricos y el surtido de la misma revisión. */
export const pedidoCopiaSyncSchema = pedidoResumenSchema
  .extend({
    partidas: z.array(pedidoPartidaSchema).min(1).max(100),
    nota_venta_id: idSchema.nullable(),
  })
  .superRefine((documento, contexto) => {
    const ids = new Set<string>(),
      ordenes = new Set<number>();
    if (documento.eliminado_en !== null)
      contexto.addIssue({
        code: 'custom',
        path: ['eliminado_en'],
        message: 'Un pedido retirado se comunica como borrado.',
      });
    for (const campo of ['fecha_pedido', 'entrega_estimada'] as const)
      if (documento[campo]?.startsWith('0000-'))
        contexto.addIssue({
          code: 'custom',
          path: [campo],
          message: 'Usa una fecha válida a partir del año 1.',
        });
    if (documento.entrega_estimada && documento.entrega_estimada < documento.fecha_pedido)
      contexto.addIssue({
        code: 'custom',
        path: ['entrega_estimada'],
        message: 'La entrega debe ser igual o posterior a la fecha del pedido.',
      });
    const cancelado = documento.estado === 'cancelado';
    if (
      cancelado
        ? !documento.cancelado_en ||
          !documento.motivo_cancelacion?.trim() ||
          documento.motivo_cancelacion.length > 1000
        : documento.cancelado_en !== null || documento.motivo_cancelacion !== null
    )
      contexto.addIssue({
        code: 'custom',
        path: ['estado'],
        message: 'Los datos de cancelación no corresponden con el estado del pedido.',
      });
    documento.partidas.forEach((p, i) => {
      if (
        p.empresa_id !== documento.empresa_id ||
        p.pedido_id !== documento.id ||
        p.eliminado_en !== null ||
        ids.has(p.id) ||
        ordenes.has(p.orden) ||
        (documento.cotizacion_id === null && p.cotizacion_partida_id !== null)
      )
        contexto.addIssue({
          code: 'custom',
          path: ['partidas', i],
          message: 'La partida no corresponde con la copia del pedido.',
        });
      ids.add(p.id);
      ordenes.add(p.orden);
    });
    try {
      const tieneSurtido = documento.partidas.some((p) => !/^0(?:\.0+)?$/.test(p.cantidad_surtida));
      const tienePendiente = documento.partidas.some(
        (p) => cantidadPendientePedido(p.cantidad, p.cantidad_surtida) !== '0.000',
      );
      if (
        (documento.estado === 'parcial' && (!tieneSurtido || !tienePendiente)) ||
        (documento.estado === 'surtido' && tienePendiente) ||
        (!['parcial', 'surtido'].includes(documento.estado) && tieneSurtido)
      )
        contexto.addIssue({
          code: 'custom',
          path: ['estado'],
          message: 'El estado del pedido no coincide con sus cantidades surtidas.',
        });
      documento.partidas.forEach((p, i) => {
        const calculada = calcularPartida(p);
        for (const campo of ['importe', 'impuesto_monto', 'total_partida'] as const)
          if (calculada[campo] !== p[campo])
            contexto.addIssue({
              code: 'custom',
              path: ['partidas', i, campo],
              message: 'El importe no coincide con los datos históricos de la partida.',
            });
      });
      const totales = calcularTotales(documento.partidas);
      for (const campo of ['subtotal', 'descuento_total', 'impuestos_total', 'total'] as const)
        if (totales[campo] !== documento[campo])
          contexto.addIssue({
            code: 'custom',
            path: [campo],
            message: 'El total no coincide con las partidas de la copia.',
          });
    } catch {
      contexto.addIssue({
        code: 'custom',
        path: ['partidas'],
        message: 'Las cantidades o los importes de la copia exceden el rango permitido.',
      });
    }
  });
export type PedidoCopiaSync = z.infer<typeof pedidoCopiaSyncSchema>;
