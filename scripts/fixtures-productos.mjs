import {
  crearId,
  productoRespuestaSchema,
  cambioSyncSchema,
} from '../packages/shared/dist/index.js';
import { perfilAjustes } from './fixtures-ajustes.mjs';
/** @param {Partial<import('../packages/shared/dist/index.js').ProductoRespuesta>} [cambios] */
export function productoSintetico(cambios = {}) {
  return productoRespuestaSchema.parse({
    id: crearId(),
    empresa_id: perfilAjustes.empresa.id,
    creado_en: '2026-10-19T12:00:00Z',
    actualizado_en: '2026-10-19T12:00:00Z',
    eliminado_en: null,
    creado_por: perfilAjustes.membresia.id,
    actualizado_por: perfilAjustes.membresia.id,
    version: 1,
    tipo: 'producto',
    sku: 'SKU-PRUEBA',
    codigo_barras: '00000123',
    nombre: 'Producto de prueba',
    descripcion: null,
    categoria_id: null,
    unidad_id: crearId(),
    impuesto_id: crearId(),
    precio_venta: '1234.50',
    precio_incluye_iva: true,
    costo: '12.34',
    controla_inventario: false,
    stock_minimo: null,
    clave_prod_serv_sat: null,
    imagen_archivo_id: null,
    activo: true,
    ...cambios,
  });
}
/** @param {ReturnType<typeof productoSintetico>} p */
export function cambioProductoSintetico(p) {
  return cambioSyncSchema.parse({
    entidad: 'producto',
    id: p.id,
    version: p.version,
    accion: 'upsert',
    datos: p,
  });
}
