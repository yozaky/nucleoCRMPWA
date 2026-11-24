import { z } from 'zod';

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

export const enlaceCheckoutSchema = z.strictObject({
  url: z.url().refine((valor) => {
    const url = new URL(valor);
    return url.origin === 'https://checkout.stripe.com' && !url.username && !url.password;
  }),
});
