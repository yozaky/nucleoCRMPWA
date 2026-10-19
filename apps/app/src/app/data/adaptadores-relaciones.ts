import {
  contactoRespuestaSchema,
  contactoSyncCrearSchema,
  contactoSyncActualizarSchema,
  direccionSchema,
  direccionSyncCrearSchema,
  direccionSyncActualizarSchema,
  jsonObjetoSchema,
  type Contacto,
  type Direccion,
} from 'shared';
import { ErrorColaSync, type AdaptadorCola } from './adaptadores-cola.js';

interface Parseador<T> {
  parse(entrada: unknown): T;
}
function adaptador<T extends Contacto | Direccion>(
  entidad: 'contacto' | 'direccion',
  filaSchema: Parseador<T>,
  crear: Parseador<unknown>,
  editar: Parseador<unknown>,
): AdaptadorCola {
  return {
    entidad,
    validar(resultado, contexto, op) {
      const fila = filaSchema.parse(resultado.datos);
      if (
        fila.id !== resultado.entidad_id ||
        fila.empresa_id !== contexto.empresa_id ||
        fila.version !== resultado.version ||
        !op.referencias?.some((ref) => ref.entidad === 'cliente' && ref.id === fila.cliente_id)
      )
        throw new ErrorColaSync();
      const referencia = { entidad, id: fila.id, version: fila.version };
      return fila.eliminado_en
        ? { ...referencia, accion: 'delete', datos: null }
        : { ...referencia, accion: 'upsert', datos: fila };
    },
    reconstruir(copia, pendientes, contexto) {
      if (copia.accion === 'delete') return null;
      let datos = filaSchema.parse(copia.datos);
      let eliminado_en: string | null = null;
      const bloqueadas = new Set<string>();
      for (const op of pendientes) {
        if (
          op.incidencia?.tipo === 'conflicto' ||
          op.incidencia?.tipo === 'rechazo' ||
          (op.depende_de !== null && bloqueadas.has(op.depende_de))
        ) {
          bloqueadas.add(op.op_id);
          continue;
        }
        if (op.tipo === `${entidad}.eliminar`) {
          if (Object.keys(op.datos).length) throw new ErrorColaSync();
          eliminado_en = op.creada_en;
          datos = filaSchema.parse({
            ...datos,
            eliminado_en,
            actualizado_en: op.creada_en,
            actualizado_por: contexto.membresia_id,
          });
        } else {
          if (eliminado_en) throw new ErrorColaSync();
          const campos =
            op.tipo === `${entidad}.actualizar`
              ? editar.parse(op.datos)
              : op.tipo === `${entidad}.crear`
                ? crear.parse(op.datos)
                : null;
          if (!campos) throw new ErrorColaSync();
          datos = filaSchema.parse({
            ...datos,
            ...jsonObjetoSchema.parse(campos),
            actualizado_en: op.creada_en,
            actualizado_por: contexto.membresia_id,
          });
        }
      }
      return { datos, eliminado_en };
    },
  };
}
export const adaptadoresRelaciones = [
  adaptador(
    'contacto',
    contactoRespuestaSchema,
    contactoSyncCrearSchema,
    contactoSyncActualizarSchema,
  ),
  adaptador('direccion', direccionSchema, direccionSyncCrearSchema, direccionSyncActualizarSchema),
];
