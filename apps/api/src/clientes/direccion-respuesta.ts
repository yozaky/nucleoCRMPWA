import { direccionSchema } from 'shared';
import type { Direccion } from '../generated/prisma/client.js';

export type FilaDireccionPublica = Omit<Direccion, 'versiones_campos'>;

export function datosDireccion(fila: FilaDireccionPublica) {
  return direccionSchema.parse({
    id: fila.id,
    empresa_id: fila.empresa_id,
    creado_en: fila.creado_en.toISOString(),
    actualizado_en: fila.actualizado_en.toISOString(),
    eliminado_en: fila.eliminado_en?.toISOString() ?? null,
    creado_por: fila.creado_por,
    actualizado_por: fila.actualizado_por,
    version: fila.version,
    cliente_id: fila.cliente_id,
    tipo: fila.tipo,
    calle: fila.calle,
    num_exterior: fila.num_exterior,
    num_interior: fila.num_interior,
    colonia: fila.colonia,
    municipio: fila.municipio,
    estado: fila.estado,
    cp: fila.cp,
    referencias: fila.referencias,
  });
}
