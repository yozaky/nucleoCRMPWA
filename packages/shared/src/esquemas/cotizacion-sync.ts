import { z } from 'zod';
import { operacionPushSchema } from './transversales.js';
import { cotizacionCrearEntradaSchema, cotizacionResumenSchema } from './cotizaciones.js';
import { cotizacionPartidaSchema } from './ventas.js';
import { idSchema } from './base.js';
import { calcularPartida, calcularTotales } from '../dinero.js';

/** Un borrador se envía completo: no se sincronizan partidas sueltas. */
export const MAX_BYTES_CAPTURA_COTIZACION = 128 * 1024;
export const cotizacionDatosOperacionSchema = z
  .strictObject({
    captura: cotizacionCrearEntradaSchema,
  })
  .refine(
    (d) => new TextEncoder().encode(JSON.stringify(d)).byteLength <= MAX_BYTES_CAPTURA_COTIZACION,
    'La cotización ocupa demasiado espacio. Reduce el texto o las partidas antes de guardar.',
  );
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

/** La unidad de lectura es el documento completo; una página nunca entrega media captura. */
export const cotizacionCopiaSyncSchema = cotizacionResumenSchema
  .extend({
    partidas: z.array(cotizacionPartidaSchema).max(100),
    nota_venta_id: idSchema.nullable(),
  })
  .superRefine((documento, contexto) => {
    const ids = new Set<string>(),
      ordenes = new Set<number>();
    if (documento.eliminado_en !== null)
      contexto.addIssue({
        code: 'custom',
        path: ['eliminado_en'],
        message: 'Una cotización retirada se comunica como borrado.',
      });
    documento.partidas.forEach((p, i) => {
      if (
        p.empresa_id !== documento.empresa_id ||
        p.cotizacion_id !== documento.id ||
        p.eliminado_en !== null ||
        ids.has(p.id) ||
        ordenes.has(p.orden)
      ) {
        contexto.addIssue({
          code: 'custom',
          path: ['partidas', i],
          message: 'La partida no corresponde con la copia de la cotización.',
        });
      }
      ids.add(p.id);
      ordenes.add(p.orden);
    });
    try {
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
      for (const campo of ['subtotal', 'descuento_total', 'impuestos_total', 'total'] as const) {
        if (totales[campo] !== documento[campo])
          contexto.addIssue({
            code: 'custom',
            path: [campo],
            message: 'El total no coincide con las partidas de la copia.',
          });
      }
    } catch {
      contexto.addIssue({
        code: 'custom',
        path: ['partidas'],
        message: 'Los importes de la copia exceden el rango permitido.',
      });
    }
  });
export type CotizacionCopiaSync = z.infer<typeof cotizacionCopiaSyncSchema>;
