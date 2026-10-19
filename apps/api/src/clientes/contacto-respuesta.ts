import { contactoRespuestaSchema } from 'shared';
import type { Contacto } from '../generated/prisma/client.js';

export type FilaContactoPublica = Omit<Contacto, 'versiones_campos'>;

export function datosContacto(fila: FilaContactoPublica) {
  return contactoRespuestaSchema.parse({
    id: fila.id,
    empresa_id: fila.empresa_id,
    creado_en: fila.creado_en.toISOString(),
    actualizado_en: fila.actualizado_en.toISOString(),
    eliminado_en: fila.eliminado_en?.toISOString() ?? null,
    creado_por: fila.creado_por,
    actualizado_por: fila.actualizado_por,
    version: fila.version,
    cliente_id: fila.cliente_id,
    nombre: fila.nombre,
    puesto: fila.puesto,
    correo: fila.correo,
    telefono: fila.telefono,
    whatsapp: fila.whatsapp,
    es_principal: fila.es_principal,
  });
}
