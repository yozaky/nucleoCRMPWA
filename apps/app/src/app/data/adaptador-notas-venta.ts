import {
  notaVentaCopiaSyncSchema,
  notaVentaDatosOperacionSchema,
  notaVentaEmitirOperacionSyncSchema,
  jsonObjetoSchema,
} from 'shared';
import { ErrorColaSync, type AdaptadorCola } from './adaptadores-cola.js';
import { proyectarNotaVentaLocal } from './nota-venta-proyeccion.js';

export const adaptadorNotasVenta: AdaptadorCola = {
  entidad: 'nota_venta',
  validar(resultado, contexto, op) {
    const copia = notaVentaCopiaSyncSchema.parse(resultado.datos);
    if (op.tipo === 'nota_venta.emitir') {
      notaVentaEmitirOperacionSyncSchema.shape.datos.parse(op.datos);
      notaVentaEmitirOperacionSyncSchema.shape.base_version.parse(op.base_version);
      if (
        copia.id !== op.entidad_id ||
        copia.id !== resultado.entidad_id ||
        copia.empresa_id !== contexto.empresa_id ||
        copia.version !== resultado.version ||
        copia.creado_por !== contexto.membresia_id ||
        (resultado.estado !== 'conflicto' &&
          copia.cliente_id !== op.referencias?.find((r) => r.entidad === 'cliente')?.id) ||
        (resultado.estado !== 'conflicto' && copia.estado === 'borrador')
      )
        throw new ErrorColaSync();
      return {
        entidad: 'nota_venta',
        accion: 'upsert',
        id: copia.id,
        version: copia.version,
        datos: jsonObjetoSchema.parse(copia),
      };
    }
    const { captura } = notaVentaDatosOperacionSchema.parse(op.datos);
    if (
      !['nota_venta.crear', 'nota_venta.actualizar'].includes(op.tipo) ||
      (op.tipo === 'nota_venta.crear') !== (op.base_version === null) ||
      copia.id !== op.entidad_id ||
      copia.id !== resultado.entidad_id ||
      copia.empresa_id !== contexto.empresa_id ||
      copia.version !== resultado.version ||
      copia.creado_por !== contexto.membresia_id ||
      (resultado.estado !== 'conflicto' && copia.cliente_id !== captura.cliente_id)
    )
      throw new ErrorColaSync();
    return {
      entidad: 'nota_venta',
      accion: 'upsert',
      id: copia.id,
      version: copia.version,
      datos: jsonObjetoSchema.parse(copia),
    };
  },
  reconstruir(copia, pendientes, contexto) {
    if (copia.accion === 'delete') return null;
    let datos = notaVentaCopiaSyncSchema.parse(copia.datos);
    if (datos.estado !== 'borrador') return { datos, eliminado_en: null };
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
      if (op.tipo === 'nota_venta.emitir') {
        notaVentaEmitirOperacionSyncSchema.shape.datos.parse(op.datos);
        notaVentaEmitirOperacionSyncSchema.shape.base_version.parse(op.base_version);
        continue;
      }
      if (!['nota_venta.crear', 'nota_venta.actualizar'].includes(op.tipo))
        throw new ErrorColaSync();
      const { captura } = notaVentaDatosOperacionSchema.parse(op.datos);
      const nombre =
        op.vista_nota_venta?.cliente_nombre ??
        (captura.cliente_id === datos.cliente_id ? datos.cliente_nombre : null);
      if (!nombre) throw new ErrorColaSync();
      datos = proyectarNotaVentaLocal(captura, {
        contexto,
        id: datos.id,
        cliente_nombre: nombre,
        fecha: op.creada_en,
        anterior: datos,
      });
    }
    return { datos, eliminado_en: null };
  },
};
