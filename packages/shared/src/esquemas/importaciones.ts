import { z } from 'zod';
import { idSchema, versionSchema } from './base.js';
import { importacionSchema } from './crm-catalogo.js';
import { paginacionSchema } from './transversales.js';

export const MAXIMO_ARCHIVO_IMPORTACION = 5 * 1024 * 1024;
export const MAXIMO_FILAS_IMPORTACION = 10_000;
export const MAXIMO_COLUMNAS_IMPORTACION = 50;
export const MAXIMO_CELDA_IMPORTACION = 10_000;
export const MAXIMO_MUESTRA_IMPORTACION = 20;

export const importacionPlantillaParametrosSchema = z.strictObject({
  tipo: z.enum(['clientes', 'productos']),
});
export const importacionColumnasRespuestaSchema = z.strictObject({
  formato: z.enum(['csv', 'xlsx']),
  columnas: z.array(z.string().trim().min(1).max(200)).min(1).max(MAXIMO_COLUMNAS_IMPORTACION),
  total_filas: z.int().min(0).max(MAXIMO_FILAS_IMPORTACION),
});

export const CAMPOS_IMPORTACION_CLIENTES = [
  'tipo',
  'nombre',
  'razon_social',
  'rfc',
  'regimen_fiscal',
  'cp_fiscal',
  'uso_cfdi_defecto',
  'correo',
  'telefono',
  'whatsapp',
  'ciclo',
  'responsable_id',
  'limite_credito',
  'dias_credito',
  'acepta_contacto',
] as const;
export const CAMPOS_IMPORTACION_PRODUCTOS = [
  'tipo',
  'nombre',
  'sku',
  'codigo_barras',
  'descripcion',
  'categoria_id',
  'unidad_clave',
  'impuesto_clave',
  'precio_venta',
  'precio_incluye_iva',
  'costo',
  'controla_inventario',
  'stock_minimo',
  'clave_prod_serv_sat',
  'activo',
] as const;

const cabecera = z
  .string()
  .min(1)
  .max(200)
  .refine(
    (valor) => valor === valor.trim() && !['__proto__', 'prototype', 'constructor'].includes(valor),
    'Usa una cabecera de texto sin espacios al principio o al final.',
  );
function mapeo<const T extends readonly [string, ...string[]]>(
  campos: T,
  requeridos: readonly string[],
) {
  return z.record(cabecera, z.enum(campos)).refine((valor) => {
    const destinos = Object.values(valor);
    return (
      Object.keys(valor).length <= MAXIMO_COLUMNAS_IMPORTACION &&
      new Set(destinos).size === destinos.length &&
      requeridos.every((c) => destinos.includes(c))
    );
  }, 'Mapea cada campo una sola vez e incluye los campos obligatorios.');
}

export const importacionValidarEntradaSchema = z.discriminatedUnion('tipo', [
  z.strictObject({
    tipo: z.literal('clientes'),
    mapeo_columnas: mapeo(CAMPOS_IMPORTACION_CLIENTES, ['nombre']),
  }),
  z.strictObject({
    tipo: z.literal('productos'),
    mapeo_columnas: mapeo(CAMPOS_IMPORTACION_PRODUCTOS, ['nombre', 'precio_venta']),
  }),
]);
export type ImportacionValidarEntrada = z.infer<typeof importacionValidarEntradaSchema>;

/** Los campos de multipart son texto; el archivo lo valida el servidor por separado. */
export const importacionCargaSchema = z
  .strictObject({
    tipo: z.enum(['clientes', 'productos']),
    mapeo_columnas: z
      .string()
      .min(1)
      .max(32_768)
      .transform((valor, contexto): unknown => {
        try {
          return JSON.parse(valor) as unknown;
        } catch {
          contexto.addIssue({ code: 'custom', message: 'Envía el mapeo como un objeto JSON.' });
          return z.NEVER;
        }
      })
      .pipe(z.record(cabecera, z.string())),
  })
  .refine((entrada) => importacionValidarEntradaSchema.safeParse(entrada).success, {
    message: 'Revisa los campos obligatorios y asigna cada destino una sola vez.',
  });

export const importacionReporteConsultaSchema = paginacionSchema.pick({ limit: true }).extend({
  cursor: idSchema.optional(),
});
export const importacionErrorResumenSchema = z.strictObject({
  id: idSchema,
  fila: z.int().positive(),
  campo: z.string().max(200).nullable(),
  mensaje: z.string().min(1).max(10_000),
});
export const importacionReporteRespuestaSchema = z.strictObject({
  importacion: importacionSchema,
  trabajo: z.enum(['pendiente', 'procesando', 'terminado', 'fallido', 'no_disponible']),
  errores: z.array(importacionErrorResumenSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export const importacionVistaPreviaSchema = z.strictObject({
  importacion_id: idSchema,
  muestra: z
    .array(
      z
        .strictObject({
          fila: z.int().min(2),
          valores: z.record(z.string().max(80), z.string().max(200)).nullable(),
          tiene_errores: z.boolean(),
          campos_recortados: z.array(z.string().max(80)).max(50),
        })
        .refine(
          (fila) => (fila.tiene_errores ? fila.valores === null : fila.valores !== null),
          'Las filas con errores no deben contener valores originales.',
        ),
    )
    .max(MAXIMO_MUESTRA_IMPORTACION),
  muestra_recortada: z.boolean(),
});
export type ImportacionReporteConsulta = z.infer<typeof importacionReporteConsultaSchema>;
export const importacionAplicarSchema = z.strictObject({ version: versionSchema });
