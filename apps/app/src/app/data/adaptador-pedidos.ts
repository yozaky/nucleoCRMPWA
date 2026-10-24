import { pedidoCopiaSyncSchema, pedidoDatosOperacionSchema, jsonObjetoSchema } from 'shared';
import { ErrorColaSync, type AdaptadorCola } from './adaptadores-cola.js';
import { proyectarPedidoLocal } from './pedido-proyeccion.js';

export const adaptadorPedidos: AdaptadorCola = {
  entidad: 'pedido',
  validar(resultado, contexto, op) {
    const copia = pedidoCopiaSyncSchema.parse(resultado.datos);
    const { captura } = pedidoDatosOperacionSchema.parse(op.datos);
    if (
      !['pedido.crear', 'pedido.actualizar'].includes(op.tipo) ||
      (op.tipo === 'pedido.crear') !== (op.base_version === null) ||
      copia.id !== op.entidad_id ||
      copia.id !== resultado.entidad_id ||
      copia.empresa_id !== contexto.empresa_id ||
      copia.version !== resultado.version ||
      copia.creado_por !== contexto.membresia_id ||
      (resultado.estado !== 'conflicto' && copia.cliente_id !== captura.cliente_id)
    )
      throw new ErrorColaSync();
    return {
      entidad: 'pedido',
      accion: 'upsert',
      id: copia.id,
      version: copia.version,
      datos: jsonObjetoSchema.parse(copia),
    };
  },
  reconstruir(copia, pendientes, contexto) {
    if (copia.accion === 'delete') return null;
    let datos = pedidoCopiaSyncSchema.parse(copia.datos);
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
      if (!['pedido.crear', 'pedido.actualizar'].includes(op.tipo)) throw new ErrorColaSync();
      const { captura } = pedidoDatosOperacionSchema.parse(op.datos);
      const nombre =
        op.vista_pedido?.cliente_nombre ??
        (captura.cliente_id === datos.cliente_id ? datos.cliente_nombre : null);
      if (!nombre) throw new ErrorColaSync();
      datos = proyectarPedidoLocal(captura, {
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
