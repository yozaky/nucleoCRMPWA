import { Decimal } from 'decimal.js';
import { z } from 'zod';
import { esRfcValido, normalizarTelefono } from '../formatos.js';
import { MONEDAS_NEGOCIO } from '../constantes.js';

z.config(z.locales.es());

export const idSchema = z.uuidv7();
export const fechaHoraSchema = z.iso.datetime({ offset: true });
export const fechaSchema = z.iso.date();
export const monedaNegocioSchema = z.enum(MONEDAS_NEGOCIO);
export const nombreSchema = z.string().trim().min(1).max(200);
export const textoSchema = z.string().max(10_000);
export const correoSchema = z
  .email()
  .max(254)
  .transform((valor) => valor.toLowerCase());
export const enteroSchema = z.int().min(0).max(2_147_483_647);
export const versionSchema = z.int().min(1).max(2_147_483_647);
export const rfcSchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine(esRfcValido, 'Revisa la estructura y fecha del RFC.');
export const telefonoSchema = z.string().transform((valor, contexto) => {
  try {
    return normalizarTelefono(valor);
  } catch {
    contexto.addIssue({ code: 'custom', message: 'Revisa el teléfono y la clave de país.' });
    return z.NEVER;
  }
});
export const cpSchema = z.string().regex(/^\d{5}$/, 'Escribe los cinco dígitos del código postal.');
export const zonaHorariaSchema = z
  .string()
  .max(80)
  .refine((valor) => {
    try {
      new Intl.DateTimeFormat('es-MX', { timeZone: valor });
      return true;
    } catch {
      return false;
    }
  }, 'Elige una zona horaria válida.');

export function decimalSchema(enteros: number, decimales: number, conSigno = false) {
  return z
    .string()
    .regex(
      new RegExp(
        `^${conSigno ? '-?' : ''}(?:0|[1-9]\\d{0,${enteros - 1}})(?:\\.\\d{1,${decimales}})?$`,
      ),
      'Escribe un decimal válido como texto, sin separadores de miles.',
    );
}
export const importeSchema = decimalSchema(12, 2);
export const importeConSignoSchema = decimalSchema(12, 2, true);
export const cantidadSchema = decimalSchema(11, 3).pipe(
  z.string().refine((v) => new Decimal(v).gt(0), 'La cantidad debe ser mayor que cero.'),
);
export const cantidadCeroSchema = decimalSchema(11, 3);
export const cantidadConSignoSchema = decimalSchema(11, 3, true);
export const tasaSchema = decimalSchema(2, 4);
export const porcentajeSchema = decimalSchema(3, 4).pipe(
  z.string().refine((v) => new Decimal(v).lte(100), 'El porcentaje debe estar entre 0 y 100.'),
);
export const bigintSchema = z
  .string()
  .regex(/^(?:0|[1-9]\d{0,18})$/)
  .pipe(
    z
      .string()
      .refine(
        (v) => BigInt(v) <= 9_223_372_036_854_775_807n,
        'El entero excede el rango permitido.',
      ),
  );

/** Columnas públicas comunes; las entradas de escritura no deben aceptar estas columnas. */
export const camposEmpresa = {
  id: idSchema,
  empresa_id: idSchema,
  creado_en: fechaHoraSchema,
  actualizado_en: fechaHoraSchema,
  creado_por: idSchema.nullable(),
  actualizado_por: idSchema.nullable(),
  version: versionSchema,
};
export const camposEntidad = { ...camposEmpresa, eliminado_en: fechaHoraSchema.nullable() };
export const camposGlobal = { id: idSchema };
export const camposMixtos = { id: idSchema, empresa_id: idSchema.nullable() };
export const camposDocumento = {
  folio: z.string().min(1).max(40),
  folio_local: z.string().max(80).nullable(),
  cliente_id: idSchema,
  vendedor_id: idSchema.nullable(),
  subtotal: importeSchema,
  descuento_total: importeSchema,
  impuestos_total: importeSchema,
  total: importeSchema,
};

/** Limita el recorrido antes de que Zod valide JSON de manera recursiva. */
export const jsonSchema = z
  .unknown()
  .superRefine((valor, contexto) => {
    const pendientes: Array<{ valor: unknown; profundidad: number }> = [{ valor, profundidad: 0 }];
    const objetos = new WeakSet<object>();
    let visitados = 0;
    while (pendientes.length) {
      const actual = pendientes.pop();
      if (!actual) break;
      visitados += 1;
      if (actual.profundidad > 32 || visitados > 10_000) {
        contexto.addIssue({
          code: 'custom',
          message: 'El contenido JSON excede la complejidad permitida.',
        });
        return;
      }
      if (actual.valor !== null && typeof actual.valor === 'object') {
        if (objetos.has(actual.valor)) {
          contexto.addIssue({
            code: 'custom',
            message: 'El contenido debe ser JSON sin referencias circulares o compartidas.',
          });
          return;
        }
        objetos.add(actual.valor);
        for (const hijo of Object.values(actual.valor))
          pendientes.push({ valor: hijo, profundidad: actual.profundidad + 1 });
      }
    }
  })
  .pipe(z.json());

export const jsonObjetoSchema = jsonSchema.pipe(z.record(z.string(), z.json()));
