import { crearId, pagoCopiaSyncSchema } from 'shared';
import type { ContextoLocal } from './modelos-locales.js';

/** Datos sintéticos compartidos por las pruebas de descarga y consulta. */
export function pagoPrueba(contexto: ContextoLocal, cliente_id = crearId()) {
  const pago = pagoCopiaSyncSchema.parse({
    id: crearId(),
    empresa_id: contexto.empresa_id,
    creado_en: '2026-10-24T12:00:00Z',
    actualizado_en: '2026-10-24T12:00:00Z',
    creado_por: contexto.membresia_id,
    actualizado_por: contexto.membresia_id,
    version: 1,
    eliminado_en: null,
    folio_recibo: 'REC-000001',
    cliente_id,
    cliente_nombre: 'Cliente sintético',
    metodo_clave: 'efectivo',
    fecha_pago: '2026-10-24',
    monto: '10.01',
    monto_aplicado: '0.00',
    sin_aplicar: '10.01',
    referencia: null,
    comprobante_archivo_id: null,
    estado: 'aplicado',
    registrado_por: contexto.membresia_id,
    cancelado_en: null,
    motivo_cancelacion: null,
    aplicaciones: [],
  });
  return { ...pago, moneda: 'MXN' as const };
}
