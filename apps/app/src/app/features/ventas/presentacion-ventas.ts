import type { Cotizacion, MonedaNegocio } from 'shared';
export type CotizacionFila = Pick<
  Cotizacion,
  'id' | 'folio' | 'estado' | 'fecha_emision' | 'vigencia_hasta' | 'total'
> & { cliente_nombre: string; moneda?: MonedaNegocio };
export interface FiltroCotizaciones {
  q: string;
  estado: '' | Cotizacion['estado'];
}
const fecha = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
/** Las fechas documentales son días del calendario de la empresa, sin desplazamiento horario. */
export function fechaDocumento(valor: string | null): string {
  return valor ? fecha.format(new Date(valor + 'T00:00:00Z')).replaceAll('.', '') : 'Sin vigencia';
}

export type PedidoFila = Pick<
  import('shared').Pedido,
  'id' | 'folio' | 'estado' | 'fecha_pedido' | 'entrega_estimada' | 'total'
> & { cliente_nombre: string; moneda?: MonedaNegocio };
export interface FiltroPedidos {
  q: string;
  estado: '' | import('shared').Pedido['estado'];
}

export type NotaVentaFila = Pick<
  import('shared').NotaVentaResumen,
  | 'id'
  | 'folio'
  | 'estado'
  | 'fecha_emision'
  | 'fecha_vencimiento'
  | 'total'
  | 'saldo'
  | 'estatus_cobro'
  | 'cliente_nombre'
> & { moneda?: MonedaNegocio };
export interface FiltroNotasVenta {
  q: string;
  estado: '' | import('shared').NotaVentaResumen['estado'];
}
