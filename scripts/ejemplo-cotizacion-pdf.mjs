import path from 'node:path';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { calcularPartida, calcularTotales } from '../packages/shared/dist/index.js';
import { cotizacionPdfEntradaSchema } from '../packages/shared/dist/pdf.js';
import { RAIZ_REPOSITORIO } from './db-local.mjs';

const req = createRequire(import.meta.url);
/** @type {typeof import('../apps/api/src/documentos-venta/pdf-cotizacion.js')} */
const { generarPdfCotizacion } = req('../apps/api/dist/documentos-venta/pdf-cotizacion.js');
const partidas = Array.from({ length: 12 }, (_, i) => {
  const { descuento_monto, ...p } = calcularPartida({
    cantidad: i === 0 ? '1.500' : '2',
    precio_unitario: i === 0 ? '19.99' : '125.50',
    precio_incluye_iva: i % 2 === 0,
    descuento_pct: i === 0 ? '12.5' : '5',
    tasa_impuesto: i % 4 === 0 ? '0.16' : i % 4 === 1 ? '0.08' : '0',
    exento: i % 4 === 3,
  });
  void descuento_monto;
  return {
    ...p,
    descripcion: `Partida ${i + 1}. Cuaderno y material de papelería para entrega acordada con el cliente.`,
    unidad: 'pza',
  };
});
const datos = cotizacionPdfEntradaSchema.parse({
  empresa: {
    nombre: 'Papelería del Centro - ejemplo',
    razon_social: 'Comercial sintética del Centro',
    rfc: 'AAA010101AAA',
    telefono: '5555550101',
    correo: 'ventas@ejemplo.invalid',
  },
  cliente: { nombre: 'Abarrotes El Mezquite - ejemplo', rfc: 'XAXX010101000' },
  cotizacion: {
    folio: 'COT-000042',
    estado: 'borrador',
    fecha_emision: '2026-10-21',
    vigencia_hasta: '2026-11-05',
    moneda: 'MXN',
    condiciones:
      'Entrega en cinco días después de confirmar el pedido.\nPrecios acordados para las cantidades indicadas. El descuento mostrado ya está incluido en los importes.\nEste documento contiene únicamente datos sintéticos para revisión.',
    ...calcularTotales(partidas),
  },
  partidas,
});
const destino = path.join(RAIZ_REPOSITORIO, 'output', 'pdf');
await mkdir(destino, { recursive: true });
await writeFile(path.join(destino, 'cotizacion-ejemplo.pdf'), await generarPdfCotizacion(datos));
console.log(`Ejemplo generado. Total: ${datos.cotizacion.total} MXN. Doce partidas sintéticas.`);
