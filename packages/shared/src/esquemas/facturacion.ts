import { z } from 'zod';
import { idSchema } from './base.js';

export const estadoFacturacionSchema = z
  .strictObject({
    estado: z.enum(['no_disponible', 'por_confirmar', 'activa', 'termina', 'disponible']),
    monto_centavos: z.int().positive().optional(),
    confirmacion: z.literal('correo').optional(),
  })
  .refine((valor) => (valor.estado === 'disponible') === (valor.monto_centavos !== undefined));

export type EstadoFacturacion = z.infer<typeof estadoFacturacionSchema>;

const confirmarPasswordSchema = z.strictObject({
  password: z.string().min(10).max(128),
});
export const retoFacturacionSchema = z.strictObject({ reto_id: idSchema });
const confirmarCodigoSchema = retoFacturacionSchema.extend({
  codigo: z.string().regex(/^\d{10}$/),
});
export const confirmarFacturacionSchema = z.union([confirmarPasswordSchema, confirmarCodigoSchema]);
export type ConfirmacionFacturacion = z.infer<typeof confirmarFacturacionSchema>;

const duenoFacturacionSchema = z.strictObject({ id: idSchema, nombre: z.string().min(1) });

export const titularFacturacionSchema = z.strictObject({
  titular: duenoFacturacionSchema.nullable(),
  confirmacion: z.enum(['password', 'correo']).nullable(),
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

const destinoDesignacion = { titular_id: idSchema };
const destinoAceptacion = { propuesta_id: idSchema };
export const designarTitularSchema = z.union([
  confirmarPasswordSchema.extend(destinoDesignacion),
  confirmarCodigoSchema.extend(destinoDesignacion),
]);
export const aceptarTitularSchema = z.union([
  confirmarPasswordSchema.extend(destinoAceptacion),
  confirmarCodigoSchema.extend(destinoAceptacion),
]);

const operacionFacturacionSchema = z.strictObject({
  empresa_id: idSchema,
  motivo: z.string().trim().min(10).max(500),
});
export const recuperarTitularFacturacionSchema =
  operacionFacturacionSchema.extend(destinoDesignacion);
export type RecuperarTitularFacturacion = z.infer<typeof recuperarTitularFacturacionSchema>;
export const conciliarCheckoutSchema = operacionFacturacionSchema.extend({ intento_id: idSchema });
export type ConciliarCheckout = z.infer<typeof conciliarCheckoutSchema>;

export const solicitarCodigoFacturacionSchema = z.discriminatedUnion('accion', [
  z.strictObject({ accion: z.literal('autorizar') }),
  z.strictObject({ accion: z.literal('cancelar_renovacion') }),
  z.strictObject({ accion: z.literal('designar'), ...destinoDesignacion }),
  z.strictObject({ accion: z.literal('aceptar'), ...destinoAceptacion }),
]);
export type AccionFacturacion = z.infer<typeof solicitarCodigoFacturacionSchema>;

export const enlaceCheckoutSchema = z.strictObject({
  url: z.url().refine((valor) => {
    const url = new URL(valor);
    return url.origin === 'https://checkout.stripe.com' && !url.username && !url.password;
  }),
});
