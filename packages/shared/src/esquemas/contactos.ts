import { z } from 'zod';
import { idSchema, versionSchema } from './base.js';
import { contactoActualizarSchema, contactoCrearSchema, contactoSchema } from './crm-catalogo.js';
import { paginacionSchema } from './transversales.js';

export const contactosConsultaSchema = paginacionSchema.extend({ cursor: idSchema.optional() });
// El padre se toma de la ruta; no se puede trasladar un contacto mediante PATCH.
export const contactoCrearEntradaSchema = contactoCrearSchema.omit({ cliente_id: true });
export const contactoActualizarEntradaSchema = contactoActualizarSchema
  .omit({ cliente_id: true })
  .refine(
    (entrada) =>
      Object.entries(entrada).some(([campo, valor]) => campo !== 'version' && valor !== undefined),
    'Indica al menos un dato del contacto que quieres cambiar.',
  );
export const contactoEliminarEntradaSchema = z.strictObject({ version: versionSchema });
// En sync la versión va en el sobre; solo el alta elige un padre y luego es inmutable.
export const contactoSyncCrearSchema = contactoCrearSchema;
export const contactoSyncActualizarSchema = contactoActualizarSchema
  .omit({ cliente_id: true, version: true })
  .refine(
    (entrada) => Object.values(entrada).some((valor) => valor !== undefined),
    'Indica al menos un dato del contacto que quieres cambiar.',
  );
export const contactoSyncEliminarSchema = z.strictObject({});
export type ContactoSyncActualizar = z.infer<typeof contactoSyncActualizarSchema>;
// Las respuestas ya son canónicas; no llevan transformaciones incompatibles con OpenAPI.
const telefonoRespuestaSchema = z
  .string()
  .regex(/^\+[1-9][0-9]{7,14}$/)
  .nullable();
export const contactoRespuestaSchema = contactoSchema.extend({
  correo: z.email().max(254).nullable(),
  telefono: telefonoRespuestaSchema,
  whatsapp: telefonoRespuestaSchema,
});
export const contactosListaRespuestaSchema = z.strictObject({
  datos: z.array(contactoRespuestaSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export type ContactosConsulta = z.infer<typeof contactosConsultaSchema>;
export type ContactoCrearEntrada = z.infer<typeof contactoCrearEntradaSchema>;
export type ContactoActualizarEntrada = z.infer<typeof contactoActualizarEntradaSchema>;
