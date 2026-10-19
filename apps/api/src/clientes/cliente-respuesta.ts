import { clienteSchema } from 'shared';
import type { Cliente } from '../generated/prisma/client.js';

export type FilaClientePublica = Omit<Cliente, 'versiones_campos'>;

export function datosClienteSync(fila: FilaClientePublica) {
  return clienteSchema.parse({
    id: fila.id,
    empresa_id: fila.empresa_id,
    version: fila.version,
    creado_en: fila.creado_en.toISOString(),
    actualizado_en: fila.actualizado_en.toISOString(),
    eliminado_en: fila.eliminado_en?.toISOString() ?? null,
    creado_por: fila.creado_por,
    actualizado_por: fila.actualizado_por,
    tipo: fila.tipo,
    nombre: fila.nombre,
    razon_social: fila.razon_social,
    rfc: fila.rfc,
    regimen_fiscal: fila.regimen_fiscal,
    cp_fiscal: fila.cp_fiscal,
    uso_cfdi_defecto: fila.uso_cfdi_defecto,
    correo: fila.correo,
    telefono: fila.telefono,
    whatsapp: fila.whatsapp,
    origen: fila.origen,
    ciclo: fila.ciclo,
    responsable_id: fila.responsable_id,
    limite_credito: fila.limite_credito?.toFixed(2) ?? null,
    dias_credito: fila.dias_credito,
    saldo_cache: fila.saldo_cache.toFixed(2),
    acepta_contacto: fila.acepta_contacto,
    aviso_entregado_en: fila.aviso_entregado_en?.toISOString() ?? null,
    bloqueado_en: fila.bloqueado_en?.toISOString() ?? null,
    anonimizado_en: fila.anonimizado_en?.toISOString() ?? null,
  });
}
