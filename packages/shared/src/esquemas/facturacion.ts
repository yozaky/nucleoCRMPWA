import { z } from 'zod';
import { idSchema } from './base.js';

export const estadoFacturacionSchema = z
  .strictObject({
    estado: z.enum(['no_disponible', 'por_confirmar', 'activa', 'termina', 'disponible']),
    monto_centavos: z.int().positive().optional(),
  })
  .refine((valor) => (valor.estado === 'disponible') === (valor.monto_centavos !== undefined));

export type EstadoFacturacion = z.infer<typeof estadoFacturacionSchema>;

export const confirmarFacturacionSchema = z.strictObject({
  password: z.string().min(10).max(128),
});

const duenoFacturacionSchema = z.strictObject({ id: idSchema, nombre: z.string().min(1) });

export const titularFacturacionSchema = z.strictObject({
  titular: duenoFacturacionSchema.nullable(),
  puede_designar: z.boolean(),
  candidatos: z.array(duenoFacturacionSchema),
  propuesta: z
    .strictObject({
      id: idSchema,
      receptor: duenoFacturacionSchema,
      vence_en: z.iso.datetime(),
      puede_aceptar: z.boolean(),
    })
    .nullable(),
  conciliar_checkout: z.boolean(),
});
export type TitularFacturacion = z.infer<typeof titularFacturacionSchema>;

export const designarTitularSchema = confirmarFacturacionSchema.extend({ titular_id: idSchema });
export const aceptarTitularSchema = confirmarFacturacionSchema.extend({ propuesta_id: idSchema });

export const enlaceCheckoutSchema = z.strictObject({
  url: z.url().refine((valor) => {
    const url = new URL(valor);
    return url.origin === 'https://checkout.stripe.com' && !url.username && !url.password;
  }),
});
