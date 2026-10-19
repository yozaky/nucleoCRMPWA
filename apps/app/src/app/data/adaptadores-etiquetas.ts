import {
  etiquetaSchema,
  etiquetaSyncCrearSchema,
  etiquetaSyncActualizarSchema,
  clienteEtiquetaSchema,
  clienteEtiquetaSyncAsignarSchema,
} from 'shared';
import { ErrorColaSync, type AdaptadorCola } from './adaptadores-cola.js';

const etiqueta: AdaptadorCola = {
  entidad: 'etiqueta',
  validar(resultado, contexto) {
    const fila = etiquetaSchema.parse(resultado.datos);
    if (
      fila.id !== resultado.entidad_id ||
      fila.empresa_id !== contexto.empresa_id ||
      fila.version !== resultado.version
    )
      throw new ErrorColaSync();
    const referencia = { entidad: 'etiqueta' as const, id: fila.id, version: fila.version };
    return fila.eliminado_en
      ? { ...referencia, accion: 'delete', datos: null }
      : { ...referencia, accion: 'upsert', datos: fila };
  },
  reconstruir(copia, pendientes, contexto) {
    if (copia.accion === 'delete') return null;
    let datos = etiquetaSchema.parse(copia.datos);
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
      if (op.tipo === 'etiqueta.eliminar') {
        if (Object.keys(op.datos).length) throw new ErrorColaSync();
        eliminado_en = op.creada_en;
        datos = { ...datos, eliminado_en };
      } else {
        if (eliminado_en) throw new ErrorColaSync();
        const campos =
          op.tipo === 'etiqueta.crear'
            ? etiquetaSyncCrearSchema.parse(op.datos)
            : op.tipo === 'etiqueta.actualizar'
              ? etiquetaSyncActualizarSchema.parse(op.datos)
              : null;
        if (!campos) throw new ErrorColaSync();
        datos = etiquetaSchema.parse({ ...datos, ...campos });
      }
      datos = { ...datos, actualizado_en: op.creada_en, actualizado_por: contexto.membresia_id };
    }
    return { datos, eliminado_en };
  },
};
const asociacion: AdaptadorCola = {
  entidad: 'cliente_etiqueta',
  validar(resultado, contexto, op) {
    const fila = clienteEtiquetaSchema.parse(resultado.datos);
    const asignar = op.tipo === 'cliente_etiqueta.asignar';
    if (
      fila.empresa_id !== contexto.empresa_id ||
      fila.version !== resultado.version ||
      (!asignar && fila.id !== resultado.entidad_id) ||
      !op.referencias?.some((r) => r.entidad === 'cliente' && r.id === fila.cliente_id) ||
      !op.referencias.some((r) => r.entidad === 'etiqueta' && r.id === fila.etiqueta_id)
    )
      throw new ErrorColaSync();
    if (asignar) {
      const par = clienteEtiquetaSyncAsignarSchema.parse(op.datos);
      if (
        par.cliente_id !== fila.cliente_id ||
        par.etiqueta_id !== fila.etiqueta_id ||
        op.base_version !== null
      )
        throw new ErrorColaSync();
    }
    const referencia = { entidad: 'cliente_etiqueta' as const, id: fila.id, version: fila.version };
    return fila.eliminado_en
      ? { ...referencia, accion: 'delete', datos: null }
      : { ...referencia, accion: 'upsert', datos: fila };
  },
  reconstruir(copia, pendientes, contexto) {
    if (copia.accion === 'delete' && (!copia.asociacion || copia.marca)) return null;
    let datos = clienteEtiquetaSchema.parse(
      copia.accion === 'upsert' ? copia.datos : copia.asociacion,
    );
    datos = { ...datos, version: copia.version };
    let eliminado_en = copia.accion === 'delete' ? datos.eliminado_en : null;
    const bloqueadas = new Set<string>();
    let restaurada = copia.accion !== 'delete';
    for (const op of pendientes) {
      if (
        op.incidencia?.tipo === 'conflicto' ||
        op.incidencia?.tipo === 'rechazo' ||
        (op.depende_de !== null && bloqueadas.has(op.depende_de))
      ) {
        bloqueadas.add(op.op_id);
        continue;
      }
      if (op.tipo === 'cliente_etiqueta.eliminar') {
        if (Object.keys(op.datos).length) throw new ErrorColaSync();
        eliminado_en = op.creada_en;
      } else if (op.tipo === 'cliente_etiqueta.reactivar') {
        if (Object.keys(op.datos).length) throw new ErrorColaSync();
        eliminado_en = null;
        restaurada = true;
      } else if (op.tipo === 'cliente_etiqueta.asignar') {
        const par = clienteEtiquetaSyncAsignarSchema.parse(op.datos);
        if (par.cliente_id !== datos.cliente_id || par.etiqueta_id !== datos.etiqueta_id)
          throw new ErrorColaSync();
      } else throw new ErrorColaSync();
      datos = {
        ...datos,
        eliminado_en,
        actualizado_en: op.creada_en,
        actualizado_por: contexto.membresia_id,
      };
    }
    return restaurada ? { datos, eliminado_en } : null;
  },
};
export const adaptadoresEtiquetas = [etiqueta, asociacion];
