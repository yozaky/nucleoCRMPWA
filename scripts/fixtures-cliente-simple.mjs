import { clienteSchema, cambioSyncSchema, crearId } from '../packages/shared/dist/index.js';
import { perfilAjustes } from './fixtures-ajustes.mjs';

/** Datos sintéticos compartidos por las pruebas de presentación de la ficha.
 * @param {Partial<import('../packages/shared/dist/index.js').Cliente>} [entrada]
 */
export function clienteSintetico(entrada = {}) {
  return clienteSchema.parse({
    id: crearId(),
    empresa_id: perfilAjustes.empresa.id,
    version: 1,
    creado_en: '2026-10-19T12:00:00Z',
    actualizado_en: '2026-10-19T12:00:00Z',
    eliminado_en: null,
    creado_por: perfilAjustes.membresia.id,
    actualizado_por: perfilAjustes.membresia.id,
    tipo: 'empresa',
    nombre: 'Comercial de prueba',
    razon_social: null,
    rfc: null,
    regimen_fiscal: null,
    cp_fiscal: null,
    uso_cfdi_defecto: null,
    correo: 'cliente@ejemplo.invalid',
    telefono: '+525512345678',
    whatsapp: '+525512345678',
    origen: 'manual',
    ciclo: 'cliente',
    responsable_id: perfilAjustes.membresia.id,
    limite_credito: null,
    dias_credito: 0,
    saldo_cache: '0.00',
    acepta_contacto: true,
    aviso_entregado_en: null,
    bloqueado_en: null,
    anonimizado_en: null,
    ...entrada,
  });
}
/** @param {import('../packages/shared/dist/index.js').Cliente} cliente */
export function cambioClienteSintetico(cliente) {
  return cambioSyncSchema.parse({
    entidad: 'cliente',
    id: cliente.id,
    version: cliente.version,
    accion: 'upsert',
    datos: cliente,
  });
}
