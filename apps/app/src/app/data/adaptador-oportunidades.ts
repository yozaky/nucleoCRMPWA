import {
  oportunidadSchema,
  oportunidadSyncActualizarSchema,
  oportunidadSyncMoverSchema,
} from 'shared';
import { ErrorColaSync, type AdaptadorCola } from './adaptadores-cola.js';

export const adaptadorOportunidades: AdaptadorCola = {
  entidad: 'oportunidad',
  validar(resultado, contexto, op) {
    const o = oportunidadSchema.parse(resultado.datos);
    if (
      ![
        'oportunidad.crear',
        'oportunidad.actualizar',
        'oportunidad.mover',
        'oportunidad.eliminar',
      ].includes(op.tipo) ||
      (op.tipo === 'oportunidad.crear') !== (op.base_version === null) ||
      o.id !== op.entidad_id ||
      o.id !== resultado.entidad_id ||
      o.empresa_id !== contexto.empresa_id ||
      o.version !== resultado.version ||
      !op.referencias?.some((r) => r.entidad === 'cliente' && r.id === o.cliente_id)
    )
      throw new ErrorColaSync();
    const referencia = { entidad: 'oportunidad' as const, id: o.id, version: o.version };
    return o.eliminado_en
      ? { ...referencia, accion: 'delete', datos: null }
      : { ...referencia, accion: 'upsert', datos: o };
  },
  reconstruir(copia, pendientes, contexto, actual) {
    if (copia.accion === 'delete') return null;
    let datos = oportunidadSchema.parse(copia.datos);
    const anterior = actual ? oportunidadSchema.parse(actual.datos) : null;
    const bloqueadas = new Set<string>();
    for (const op of pendientes) {
      if (
        op.incidencia?.tipo === 'rechazo' ||
        op.incidencia?.tipo === 'conflicto' ||
        (op.depende_de && bloqueadas.has(op.depende_de))
      ) {
        bloqueadas.add(op.op_id);
        continue;
      }
      if (datos.eliminado_en) throw new ErrorColaSync();
      if (op.tipo === 'oportunidad.eliminar') {
        if (Object.keys(op.datos).length) throw new ErrorColaSync();
        datos = { ...datos, eliminado_en: op.creada_en };
      } else if (op.tipo === 'oportunidad.actualizar') {
        datos = oportunidadSchema.parse({
          ...datos,
          ...oportunidadSyncActualizarSchema.parse(op.datos),
        });
      } else if (op.tipo === 'oportunidad.mover') {
        const e = oportunidadSyncMoverSchema.parse(op.datos);
        datos = {
          ...datos,
          ...e,
          motivo_perdida: e.motivo_perdida ?? null,
          cerrada_en: anterior?.etapa_id === e.etapa_id ? anterior.cerrada_en : datos.cerrada_en,
        };
      } else throw new ErrorColaSync();
      datos = { ...datos, actualizado_en: op.creada_en, actualizado_por: contexto.membresia_id };
    }
    return { datos, eliminado_en: datos.eliminado_en };
  },
};
