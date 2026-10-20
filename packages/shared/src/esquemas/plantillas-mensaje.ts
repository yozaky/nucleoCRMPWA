import { z } from 'zod';
import { idSchema, versionSchema } from './base.js';
import { plantillaMensajeSchema } from './crm-catalogo.js';
export const VARIABLES_PLANTILLA = ['cliente', 'empresa', 'folio', 'saldo', 'vencimiento'] as const;
type Variable = (typeof VARIABLES_PLANTILLA)[number];
const etiqueta = /\{\{\s*([a-z_]+)\s*\}\}/g;
export function textoPlantillaValido(texto: string): boolean {
  let valido = true;
  const resto = texto.replace(etiqueta, (_coincidencia: string, clave: string) => {
    if (!VARIABLES_PLANTILLA.some((v) => v === clave)) valido = false;
    return '';
  });
  return valido && !resto.includes('{{') && !resto.includes('}}');
}
export function renderizarPlantilla(
  texto: string,
  variables: Partial<Record<Variable, string>>,
): string {
  if (!textoPlantillaValido(texto)) throw new Error('Revisa las variables de la plantilla.');
  const salida = texto.replace(etiqueta, (_coincidencia: string, clave: Variable) => {
    const valor = Object.hasOwn(variables, clave) ? variables[clave] : undefined;
    if (typeof valor !== 'string' || !valor.trim())
      throw new Error('Faltan datos autorizados para completar el mensaje.');
    return valor;
  });
  if (!salida.trim() || salida.length > 10000)
    throw new Error('El mensaje debe tener entre 1 y 10000 caracteres.');
  return salida;
}
const campos = plantillaMensajeSchema
  .pick({ clave: true, canal: true, texto: true, activa: true })
  .extend({
    texto: plantillaMensajeSchema.shape.texto.refine(
      textoPlantillaValido,
      'Usa solo cliente, empresa, folio, saldo y vencimiento con doble llave.',
    ),
  });
export const plantillaCrearSchema = campos;
export const plantillaActualizarSchema = campos
  .partial()
  .extend({ version: versionSchema })
  .omit({ clave: true, canal: true })
  .refine(
    (e) => Object.entries(e).some(([k, v]) => k !== 'version' && v !== undefined),
    'Indica al menos un cambio.',
  );
export const plantillasListaSchema = z.strictObject({
  datos: z.array(plantillaMensajeSchema).max(50),
});
export const plantillaRenderSchema = z.strictObject({ cliente_id: idSchema });
export const plantillaRenderRespuestaSchema = z.strictObject({
  texto: z.string().min(1).max(10000),
  canal: z.enum(['whatsapp', 'correo']),
  enlace_whatsapp: z.url().startsWith('https://wa.me/').nullable(),
});
export type PlantillaCrear = z.infer<typeof plantillaCrearSchema>;
export type PlantillaActualizar = z.infer<typeof plantillaActualizarSchema>;
