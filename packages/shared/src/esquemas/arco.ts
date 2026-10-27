import { z } from 'zod';
import {
  fechaHoraSchema,
  fechaSchema,
  idSchema,
  versionSchema,
  zonaHorariaSchema,
} from './base.js';
import {
  paginacionSchema,
  solicitudArcoCrearSchema,
  solicitudArcoSchema,
} from './transversales.js';
const textoRequerido = z.string().trim().min(1).max(10_000);
export const arcoCrearSchema = z
  .strictObject({
    ...solicitudArcoCrearSchema.shape,
    id: idSchema,
    descripcion: textoRequerido,
    contacto: z.string().trim().min(1).max(254),
  })
  .refine(
    (v) => (v.cliente_id === null) !== (v.usuario_id === null),
    'Selecciona un solo titular.',
  );
export const arcoConsultaSchema = paginacionSchema.extend({
  cursor: idSchema.optional(),
  estado: solicitudArcoSchema.shape.estado.optional(),
  derecho: solicitudArcoSchema.shape.derecho.optional(),
  cliente_id: idSchema.optional(),
});
export const arcoResumenSchema = z.strictObject({
  id: idSchema,
  version: versionSchema,
  cliente_id: idSchema.nullable(),
  usuario_id: idSchema.nullable(),
  titular_nombre: z.string().min(1).max(200),
  solicitante: solicitudArcoSchema.shape.solicitante,
  derecho: solicitudArcoSchema.shape.derecho,
  estado: solicitudArcoSchema.shape.estado,
  recibida_en: fechaHoraSchema,
  fecha_limite: fechaSchema,
  ampliada_en: fechaHoraSchema.nullable(),
  identidad_verificada_en: fechaHoraSchema.nullable(),
  resuelta_en: fechaHoraSchema.nullable(),
});
export const arcoEventoSchema = z.strictObject({
  id: idSchema,
  accion: z.enum([
    'recibir',
    'iniciar',
    'verificar_identidad',
    'revisar_plazo',
    'ampliar',
    'atender',
    'rechazar',
  ]),
  estado: solicitudArcoSchema.shape.estado,
  fecha_limite: fechaSchema,
  comentario: z.string().max(10_000).nullable(),
  ocurrio_en: fechaHoraSchema,
});
export const arcoListaSchema = z.strictObject({
  datos: z.array(arcoResumenSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
  zona_horaria: zonaHorariaSchema,
});
export const arcoDetalleSchema = z.strictObject({
  solicitud: arcoResumenSchema.extend({
    contacto: z.string().max(254),
    descripcion: z.string().max(10_000),
    resolucion: z.string().max(10_000).nullable(),
  }),
  historial: z.array(arcoEventoSchema).max(100),
  zona_horaria: zonaHorariaSchema,
});
export const arcoSeguimientoSchema = z.discriminatedUnion('accion', [
  z.strictObject({ version: versionSchema, accion: z.literal('iniciar') }),
  z.strictObject({
    version: versionSchema,
    accion: z.literal('verificar_identidad'),
    confirmada: z.literal(true),
    motivo: textoRequerido,
  }),
  z.strictObject({
    version: versionSchema,
    accion: z.literal('revisar_plazo'),
    fecha_limite: fechaSchema,
    motivo: textoRequerido,
  }),
  z.strictObject({ version: versionSchema, accion: z.literal('ampliar'), motivo: textoRequerido }),
  z.strictObject({
    version: versionSchema,
    accion: z.enum(['atender', 'rechazar']),
    resolucion: textoRequerido,
  }),
]);
export type ArcoCrear = z.infer<typeof arcoCrearSchema>;
export type ArcoConsulta = z.infer<typeof arcoConsultaSchema>;
export type ArcoResumen = z.infer<typeof arcoResumenSchema>;
export type ArcoDetalle = z.infer<typeof arcoDetalleSchema>;
export type ArcoSeguimiento = z.infer<typeof arcoSeguimientoSchema>;
