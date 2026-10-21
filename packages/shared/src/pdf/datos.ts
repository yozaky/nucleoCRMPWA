import { z } from 'zod';
import { Decimal } from 'decimal.js';
import { cotizacionPartidaSchema } from '../esquemas/ventas.js';
import { calcularPartida, calcularTotales } from '../dinero.js';
export const contactoPdfSchema = z.strictObject({
  nombre: z.string().trim().min(1).max(300),
  razon_social: z.string().trim().max(300).nullable().optional(),
  rfc: z.string().trim().max(13).nullable().optional(),
  telefono: z.string().trim().max(30).nullable().optional(),
  correo: z.email().max(254).nullable().optional(),
});
export const partidaPdfSchema = cotizacionPartidaSchema.pick({
  descripcion: true,
  unidad: true,
  cantidad: true,
  precio_unitario: true,
  precio_incluye_iva: true,
  descuento_pct: true,
  tasa_impuesto: true,
  exento: true,
  importe: true,
  impuesto_monto: true,
  total_partida: true,
});

export function validarImportesPdf(
  d: {
    partidas: z.infer<typeof partidaPdfSchema>[];
    documento: {
      subtotal: string;
      impuestos_total: string;
      descuento_total: string;
      total: string;
    };
  },
  c: z.RefinementCtx,
  campoDocumento: string,
) {
  try {
    for (const [i, p] of d.partidas.entries()) {
      if (p.exento && !new Decimal(p.tasa_impuesto).isZero())
        throw new Error('IVA exento con tasa.');
      const esperado = calcularPartida(p);
      for (const k of ['importe', 'impuesto_monto', 'total_partida'] as const)
        if (!new Decimal(p[k]).eq(esperado[k]))
          c.addIssue({
            code: 'custom',
            path: ['partidas', i, k],
            message: 'El importe no coincide con el cálculo de la partida.',
          });
    }
    const totales = calcularTotales(d.partidas);
    for (const k of ['subtotal', 'impuestos_total', 'descuento_total', 'total'] as const)
      if (!new Decimal(d.documento[k]).eq(totales[k]))
        c.addIssue({
          code: 'custom',
          path: [campoDocumento, k],
          message: 'El total no coincide con las partidas.',
        });
  } catch {
    c.addIssue({
      code: 'custom',
      path: ['partidas'],
      message: 'Revisa los importes e impuestos del documento.',
    });
  }
}
