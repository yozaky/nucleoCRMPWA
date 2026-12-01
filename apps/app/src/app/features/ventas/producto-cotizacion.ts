import type { PartidaEntradaCotizacion } from './partidas-borrador.js';
export interface ProductoParaCotizar {
  id: string;
  nombre: string;
  sku: string | null;
  imagen_archivo_id?: string | null;
  activo: boolean;
  unidad: string;
  precio: string;
  precio_incluye_iva: boolean;
  impuesto_id: string | null;
  tasa_impuesto: string;
  exento: boolean;
}
export function partidaDesdeProducto(
  p: ProductoParaCotizar,
): Omit<PartidaEntradaCotizacion, 'orden'> {
  return {
    producto_id: p.id,
    descripcion: p.nombre,
    unidad: p.unidad,
    cantidad: '1',
    precio_unitario: p.precio,
    precio_incluye_iva: p.precio_incluye_iva,
    descuento_pct: '0',
    impuesto_id: p.impuesto_id,
    tasa_impuesto: p.tasa_impuesto,
    exento: p.exento,
  };
}
