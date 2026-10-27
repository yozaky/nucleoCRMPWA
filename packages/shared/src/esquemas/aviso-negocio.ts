import { z } from 'zod';
import { fechaHoraSchema, idSchema, versionSchema } from './base.js';

/** Texto plano: las vistas nunca interpretan HTML aportado por un negocio. */
const textoAviso = (maximo: number) =>
  z
    .string()
    .trim()
    .min(1, 'Completa este dato del aviso.')
    .max(maximo)
    .refine(
      (s) =>
        !/[<>]/.test(s) &&
        Array.from(s).every((caracter) => {
          const codigo = caracter.codePointAt(0) ?? 0;
          return (codigo >= 32 && codigo !== 127) || [9, 10, 13].includes(codigo);
        }),
      'Escribe texto sin etiquetas HTML ni caracteres de control.',
    );
const finalidadesAviso = (minimo: number) =>
  z
    .array(textoAviso(300))
    .min(minimo)
    .max(8)
    .refine(
      (v) => new Set(v.map((s) => s.toLocaleLowerCase('es-MX'))).size === v.length,
      'No repitas una finalidad.',
    );
export const configuracionAvisoNegocioSchema = z.strictObject({
  responsable: textoAviso(200),
  domicilio: textoAviso(1000),
  area_arco: textoAviso(200),
  correo_arco: z.email().max(254).toLowerCase(),
  datos_tratados: z
    .array(z.enum(['identificacion', 'contacto', 'fiscales', 'operaciones']))
    .min(1)
    .max(4)
    .refine((v) => new Set(v).size === v.length, 'No repitas una categoría de datos.'),
  finalidades_principales: finalidadesAviso(1),
  finalidades_secundarias: finalidadesAviso(0),
  medios_limitar_uso: textoAviso(1500),
  medio_cambios: textoAviso(1000),
});
export const textosAvisoNegocioSchema = z.strictObject({
  borrador: z.literal(true),
  simplificado: z.string().min(1).max(20000),
  integral: z.string().min(1).max(20000),
});
export const publicacionAvisoNegocioSchema = textosAvisoNegocioSchema.extend({
  id: idSchema,
  version: versionSchema,
  responsable: textoAviso(200),
  publicado_en: fechaHoraSchema,
});
export const avisoNegocioRespuestaSchema = z.strictObject({
  id: idSchema,
  version: versionSchema,
  actualizado_en: fechaHoraSchema,
  configuracion: configuracionAvisoNegocioSchema,
  previsualizacion: textosAvisoNegocioSchema,
  publicacion: publicacionAvisoNegocioSchema.nullable(),
});
export const avisoNegocioConsultaSchema = z.strictObject({
  aviso: avisoNegocioRespuestaSchema.nullable(),
});
export const avisoNegocioGuardarSchema = z.strictObject({
  version: versionSchema.optional(),
  configuracion: configuracionAvisoNegocioSchema,
});
export const avisoNegocioPublicarSchema = z.strictObject({ version: versionSchema });
export const avisoPublicoConsultaSchema = z.strictObject({ aviso: idSchema });
export type ConfiguracionAvisoNegocio = z.infer<typeof configuracionAvisoNegocioSchema>;
export type PublicacionAvisoNegocio = z.infer<typeof publicacionAvisoNegocioSchema>;
export type AvisoNegocioRespuesta = z.infer<typeof avisoNegocioRespuestaSchema>;
