import { notaVentaCopiaSyncSchema, type NotaVentaDetalle } from 'shared';

/** La caché compartida de sync omite costos incluso para el dueño. */
export function copiaNotaVentaSync(detalle: NotaVentaDetalle) {
  return notaVentaCopiaSyncSchema.parse({
    ...detalle.nota_venta,
    cliente_nombre: detalle.cliente_nombre,
    partidas: detalle.partidas.map((p) => {
      const copia = { ...p };
      delete copia.costo_unitario;
      return copia;
    }),
  });
}
