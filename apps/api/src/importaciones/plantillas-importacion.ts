import Papa from 'papaparse';
import { CAMPOS_IMPORTACION_CLIENTES, CAMPOS_IMPORTACION_PRODUCTOS } from 'shared';

/** Datos sintéticos; las columnas opcionales corresponden a los derechos vigentes. */
export function plantillaImportacion(
  tipo: 'clientes' | 'productos',
  opciones = { datos_cfdi: true, costos: true },
) {
  const fiscales = [
    'rfc',
    'regimen_fiscal',
    'cp_fiscal',
    'uso_cfdi_defecto',
    'clave_prod_serv_sat',
  ];
  const campos = (tipo === 'clientes' ? CAMPOS_IMPORTACION_CLIENTES : CAMPOS_IMPORTACION_PRODUCTOS)
    .filter((campo) => opciones.datos_cfdi || !fiscales.includes(campo))
    .filter((campo) => opciones.costos || campo !== 'costo');
  const ejemplo: Record<string, string> =
    tipo === 'clientes'
      ? {
          tipo: 'persona',
          nombre: 'Cliente de ejemplo',
          correo: 'cliente@ejemplo.invalid',
          cp_fiscal: '00123',
          ciclo: 'cliente',
          dias_credito: '0',
          acepta_contacto: 'si',
        }
      : {
          tipo: 'producto',
          nombre: 'Producto de ejemplo',
          sku: '00001',
          precio_venta: '19.99',
          unidad_clave: 'H87',
          impuesto_clave: 'iva_16',
          precio_incluye_iva: 'no',
          controla_inventario: 'no',
          activo: 'si',
        };
  const csv = Papa.unparse(
    { fields: [...campos], data: [campos.map((c) => ejemplo[c] ?? '')] },
    { newline: '\r\n', escapeFormulae: true },
  );
  return {
    nombre: `plantilla-${tipo}.csv`,
    mime: 'text/csv; charset=utf-8',
    contenido: Buffer.from('\uFEFF' + csv + '\r\n', 'utf8'),
    mapeo_columnas: Object.fromEntries(campos.map((c) => [c, c])),
  };
}
