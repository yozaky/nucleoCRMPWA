import { movimientoKardexSchema, movimientosListaSchema } from 'shared';
export type MovimientoKardex = ReturnType<typeof movimientoKardexSchema.parse>;
export type PaginaKardex = ReturnType<typeof movimientosListaSchema.parse>;
export function comprobarKardex(
  p: PaginaKardex,
  empresa: string,
  almacen: string,
  producto: string,
  costos: boolean,
): PaginaKardex {
  if (
    p.datos.some(
      (f, i) =>
        f.empresa_id !== empresa ||
        f.almacen_id !== almacen ||
        f.producto_id !== producto ||
        (i > 0 && f.id <= (p.datos[i - 1]?.id ?? '')),
    ) ||
    (p.siguiente_cursor !== null && p.siguiente_cursor !== p.datos.at(-1)?.id)
  )
    throw new Error('La historia no corresponde al producto y almacén solicitados.');
  return {
    ...p,
    datos: p.datos.map(({ costo_unitario, ...f }) => ({
      ...f,
      ...(costos ? { costo_unitario } : {}),
    })),
  };
}
export function tipoMovimiento(m: MovimientoKardex): string {
  if (m.ref_tipo === 'nota_venta') return m.revierte_a ? 'Devolución de venta' : 'Salida por venta';
  if (m.revierte_a) return 'Reverso';
  return {
    entrada: 'Entrada',
    salida: 'Salida',
    ajuste: 'Ajuste',
    merma: 'Merma',
    devolucion: 'Devolución',
    inventario_inicial: 'Inventario inicial',
  }[m.tipo];
}
