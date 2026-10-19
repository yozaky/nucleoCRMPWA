import { z } from 'zod';
import { CICLOS_CLIENTE } from '../constantes.js';
import { idSchema, versionSchema } from './base.js';
import {
  clienteActualizarSchema,
  clienteConsultaSchema,
  clienteCrearSchema,
  clienteSchema,
} from './crm-catalogo.js';
import { paginacionSchema } from './transversales.js';

export const clientesConsultaSchema = paginacionSchema.extend({
  cursor: idSchema.optional(),
  responsable_id: idSchema.optional(),
  ciclo: z.enum(CICLOS_CLIENTE).optional(),
});
// Las entradas normalizan; las salidas ya son canónicas y deben describirse en OpenAPI.
const telefonoRespuestaSchema = z
  .string()
  .regex(/^\+[1-9][0-9]{7,14}$/)
  .nullable();
export const clienteRespuestaSchema = z.union([
  clienteSchema.extend({
    correo: z.email().max(254).nullable(),
    telefono: telefonoRespuestaSchema,
    whatsapp: telefonoRespuestaSchema,
  }),
  clienteConsultaSchema.extend({ telefono: telefonoRespuestaSchema }),
]);
export const clientesListaRespuestaSchema = z.strictObject({
  datos: z.array(clienteRespuestaSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export const clienteActualizarEntradaSchema = clienteActualizarSchema.refine(
  (entrada) =>
    Object.entries(entrada).some(([campo, valor]) => campo !== 'version' && valor !== undefined),
  'Indica al menos un dato del cliente que quieres cambiar.',
);
export const clienteEliminarSchema = z.strictObject({ version: versionSchema });
export type ClientesConsulta = z.infer<typeof clientesConsultaSchema>;
export type ClienteCrearEntrada = z.infer<typeof clienteCrearSchema>;
export type ClienteActualizarEntrada = z.infer<typeof clienteActualizarEntradaSchema>;
