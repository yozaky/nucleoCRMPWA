import { z } from 'zod';
import { ALCANCES, ESTADOS_MEMBRESIA, ROLES } from '../constantes.js';
import { idSchema, nombreSchema, versionSchema } from './base.js';
import { membresiaSchema } from './identidad.js';
import { paginacionSchema } from './transversales.js';

export const usuariosConsultaSchema = paginacionSchema.extend({
  cursor: idSchema.optional(),
  estado: z.enum(ESTADOS_MEMBRESIA).optional(),
});
export const usuarioMembresiaRespuestaSchema = membresiaSchema
  .pick({
    id: true,
    estado: true,
    alcance_datos: true,
    puede_cobrar: true,
    version: true,
    desde: true,
    hasta: true,
  })
  .extend({
    rol: z.enum(ROLES),
    usuario: z.strictObject({ id: idSchema, nombre: nombreSchema, correo: z.email().max(254) }),
  });
export const usuariosListaRespuestaSchema = z.strictObject({
  datos: z.array(usuarioMembresiaRespuestaSchema),
  siguiente_cursor: idSchema.nullable(),
});
export const usuarioMembresiaActualizarEntradaSchema = z
  .strictObject({
    version: versionSchema,
    rol: z.enum(ROLES).optional(),
    estado: z.enum(['activa', 'suspendida', 'baja']).optional(),
    alcance_datos: z.enum(ALCANCES).optional(),
    puede_cobrar: z.boolean().optional(),
  })
  .refine(
    (entrada) =>
      Object.entries(entrada).some(([clave, valor]) => clave !== 'version' && valor !== undefined),
    'Indica al menos un cambio de membresía.',
  );
export type UsuariosConsulta = z.infer<typeof usuariosConsultaSchema>;
export type UsuarioMembresiaActualizarEntrada = z.infer<
  typeof usuarioMembresiaActualizarEntradaSchema
>;
