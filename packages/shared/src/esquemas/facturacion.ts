import { z } from 'zod';
import { fechaHoraSchema, idSchema } from './base.js';
import { planSchema, suscripcionSchema } from './identidad.js';

export const estadoFacturacionSchema = z
  .strictObject({
    estado: z.enum(['no_disponible', 'por_confirmar', 'activa', 'termina', 'disponible']),
    monto_centavos: z.int().positive().optional(),
    confirmacion: z.literal('correo').optional(),
    oferta_id: idSchema.optional(),
    nombre_plan: z.string().min(1).optional(),
    modo_prueba: z.literal(true).optional(),
    puede_actualizar_tarjeta: z.literal(true).optional(),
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

const seleccionOferta = { oferta_id: idSchema.optional() };
export const autorizarFacturacionSchema = z.union([
  confirmarPasswordSchema.extend(seleccionOferta),
  confirmarCodigoSchema.extend(seleccionOferta),
]);
export type AutorizarFacturacion = z.infer<typeof autorizarFacturacionSchema>;
const seleccionCambio = { oferta_id: idSchema };
export const prepararCambioPlanSchema = z.union([
  confirmarPasswordSchema.extend(seleccionCambio),
  confirmarCodigoSchema.extend(seleccionCambio),
]);
export type PrepararCambioPlan = z.infer<typeof prepararCambioPlanSchema>;
export const programarCambioPlanSchema = z.strictObject({ cambio_id: idSchema });
export type ProgramarCambioPlan = z.infer<typeof programarCambioPlanSchema>;
export const periodicidadFacturacionSchema = suscripcionSchema.shape.periodicidad;
export const ofertaFacturacionSchema = z.strictObject({
  id: idSchema,
  plan: planSchema.shape.clave,
  nombre: planSchema.shape.nombre,
  version: z.int().positive(),
  periodicidad: periodicidadFacturacionSchema,
  moneda: z.literal('MXN'),
  importe_base_centavos: z.int().positive(),
  impuesto_centavos: z.int().nonnegative(),
  monto_centavos: z.int().positive(),
});
export const ofertasFacturacionSchema = z.strictObject({ datos: z.array(ofertaFacturacionSchema) });
export type OfertaFacturacion = z.infer<typeof ofertaFacturacionSchema>;
export type OfertasFacturacion = z.infer<typeof ofertasFacturacionSchema>;

export const cambioPlanFacturacionSchema = z.strictObject({
  id: idSchema,
  oferta_id: idSchema,
  nombre_plan: planSchema.shape.nombre,
  periodicidad: periodicidadFacturacionSchema,
  monto_centavos: z.int().positive(),
  efectivo_en: fechaHoraSchema,
  estado: z.enum(['preparada', 'programada']),
});
export const estadoCambioPlanSchema = z.strictObject({
  cambio: cambioPlanFacturacionSchema.nullable(),
});
export type CambioPlanFacturacion = z.infer<typeof cambioPlanFacturacionSchema>;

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

export const consultarReversionesSchema = z.strictObject({
  empresa_id: idSchema,
  estado: z.enum(['pendiente', 'revisada']).default('pendiente'),
  cursor: idSchema.optional(),
  limite: z.coerce.number().int().min(1).max(50).default(20),
});
export type ConsultarReversiones = z.infer<typeof consultarReversionesSchema>;

export const tipoReversionStripeSchema = z.enum(['reembolso_total', 'contracargo_perdido']);
export const reversionesFacturacionSchema = z.strictObject({
  datos: z
    .array(
      z.strictObject({
        id: idSchema,
        cobro_id: idSchema,
        factura_externa: z.string().nullable(),
        tipo: tipoReversionStripeSchema,
        cargo_externo: z.string().min(1),
        referencia_externa: z.string().min(1),
        monto_centavos: z.int().positive(),
        periodo_fin: fechaHoraSchema.nullable(),
        creado_en: fechaHoraSchema,
        revisado_en: fechaHoraSchema.nullable(),
        motivo_revision: z.string().nullable(),
      }),
    )
    .max(50),
  siguiente_cursor: idSchema.nullable(),
});

export const resolverReversionSchema = operacionFacturacionSchema.extend({
  reversion_id: idSchema,
});
export type ResolverReversion = z.infer<typeof resolverReversionSchema>;

export const solicitarCodigoFacturacionSchema = z.discriminatedUnion('accion', [
  z.strictObject({ accion: z.literal('autorizar'), ...seleccionOferta }),
  z.strictObject({ accion: z.literal('programar_cambio'), ...seleccionCambio }),
  z.strictObject({ accion: z.literal('cancelar_renovacion') }),
  z.strictObject({ accion: z.literal('actualizar_tarjeta') }),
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

export const enlacePortalStripeSchema = z.strictObject({
  url: z.url().refine((valor) => {
    const url = new URL(valor);
    const sesion =
      /^\/p\/session\/[A-Za-z0-9_-]+$/.test(url.pathname) ||
      (url.pathname === '/p/session' && Boolean(url.searchParams.get('secret')));
    return url.origin === 'https://billing.stripe.com' && sesion && !url.username && !url.password;
  }),
});
