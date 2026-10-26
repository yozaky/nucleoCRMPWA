import {
  compararImportes,
  jsonObjetoSchema,
  pagoCopiaSyncSchema,
  pagoRegistrarEntradaSchema,
} from 'shared';
import { ErrorColaSync, type AdaptadorCola } from './adaptadores-cola.js';
export const adaptadorPagos: AdaptadorCola = {
  entidad: 'pago',
  validar(resultado, contexto, op) {
    const copia = pagoCopiaSyncSchema.parse(resultado.datos);
    const e = pagoRegistrarEntradaSchema.parse(op.datos['captura']);
    if (
      op.tipo !== 'pago.registrar' ||
      op.base_version !== null ||
      copia.id !== op.entidad_id ||
      copia.id !== resultado.entidad_id ||
      copia.empresa_id !== contexto.empresa_id ||
      copia.version !== resultado.version ||
      copia.creado_por !== contexto.membresia_id ||
      copia.cliente_id !== e.cliente_id ||
      compararImportes(copia.monto, e.monto) !== 0 ||
      copia.metodo_clave !== e.metodo_clave ||
      copia.fecha_pago !== e.fecha_pago ||
      copia.referencia !== e.referencia ||
      copia.comprobante_archivo_id !== e.comprobante_archivo_id ||
      copia.aplicaciones.length !== e.aplicaciones.length ||
      e.aplicaciones.some(
        (a) =>
          !copia.aplicaciones.some(
            (b) =>
              b.nota_venta_id === a.nota_venta_id &&
              compararImportes(b.monto_aplicado, a.monto_aplicado) === 0,
          ),
      ) ||
      copia.folio_recibo === 'Recibo local'
    )
      throw new ErrorColaSync();
    return {
      entidad: 'pago',
      accion: 'upsert',
      id: copia.id,
      version: copia.version,
      datos: jsonObjetoSchema.parse(copia),
    };
  },
  reconstruir(copia) {
    if (copia.accion === 'delete') return null;
    return { datos: pagoCopiaSyncSchema.parse(copia.datos), eliminado_en: null };
  },
};
