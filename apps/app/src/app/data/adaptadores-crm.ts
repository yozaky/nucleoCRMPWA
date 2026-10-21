import { ESQUEMAS_ENTIDAD } from 'shared';
import { ErrorColaSync, type AdaptadorCola } from './adaptadores-cola.js';

/** Los agregados solo aceptan altas: la copia autorizada del servidor prevalece. */
function agregado(entidad: 'nota' | 'tarea' | 'actividad'): AdaptadorCola {
  return {
    entidad,
    validar(resultado, contexto, op) {
      const fila = ESQUEMAS_ENTIDAD[entidad].parse(resultado.datos);
      if (
        op.tipo !== `${entidad}.crear` ||
        op.base_version !== null ||
        fila.id !== op.entidad_id ||
        fila.id !== resultado.entidad_id ||
        fila.empresa_id !== contexto.empresa_id ||
        fila.version !== resultado.version ||
        ('oportunidad_id' in fila &&
          fila.oportunidad_id &&
          !op.referencias?.some(
            (r) => r.entidad === 'oportunidad' && r.id === fila.oportunidad_id,
          )) ||
        (fila.cliente_id &&
          !op.referencias?.some((r) => r.entidad === 'cliente' && r.id === fila.cliente_id))
      )
        throw new ErrorColaSync();
      const referencia = { entidad, id: fila.id, version: fila.version };
      return 'eliminado_en' in fila && fila.eliminado_en
        ? { ...referencia, accion: 'delete', datos: null }
        : { ...referencia, accion: 'upsert', datos: fila };
    },
    reconstruir(copia) {
      if (copia.accion === 'delete') return null;
      const datos = ESQUEMAS_ENTIDAD[entidad].parse(copia.datos);
      return { datos, eliminado_en: 'eliminado_en' in datos ? datos.eliminado_en : null };
    },
  };
}
export const adaptadoresCrm = [agregado('nota'), agregado('tarea'), agregado('actividad')];
