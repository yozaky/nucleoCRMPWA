import { z } from 'zod';

export const MAXIMO_ARCHIVO_IMPORTACION = 5 * 1024 * 1024;
export const MAXIMO_FILAS_IMPORTACION = 10_000;
export const MAXIMO_COLUMNAS_IMPORTACION = 50;
export const MAXIMO_CELDA_IMPORTACION = 10_000;
export const MAXIMO_MUESTRA_IMPORTACION = 20;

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
