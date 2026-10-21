import { oportunidadSchema } from 'shared';
import { ErrorColaSync, type AdaptadorCola } from './adaptadores-cola.js';

export const adaptadorOportunidades: AdaptadorCola = {
  entidad: 'oportunidad',
  validar(resultado, contexto, op) {
    const o = oportunidadSchema.parse(resultado.datos);
    if (
      op.tipo !== 'oportunidad.crear' ||
      op.base_version !== null ||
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
  reconstruir(copia) {
    if (copia.accion === 'delete') return null;
    const datos = oportunidadSchema.parse(copia.datos);
    return { datos, eliminado_en: datos.eliminado_en };
  },
};
