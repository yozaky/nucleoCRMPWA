import { EstadoLocalComponent } from '../../shared/estado-local.component.js';
import { RouterLink } from '@angular/router';
import { Component, input } from '@angular/core';
import type { Pedido, PedidoPartida } from 'shared';
import { EstadoEtiquetaComponent } from '../../shared/estado-etiqueta.component.js';
import { ImporteComponent } from '../../shared/importe.component.js';
import { TotalesCotizacionComponent } from './totales-cotizacion.component.js';
import { fechaDocumento } from './presentacion-ventas.js';
export type CabeceraPedidoVista = Pick<
  Pedido,
  | 'folio'
  | 'estado'
  | 'fecha_pedido'
  | 'entrega_estimada'
  | 'subtotal'
  | 'impuestos_total'
  | 'total'
  | 'descuento_total'
  | 'notas'
  | 'cotizacion_id'
  | 'motivo_cancelacion'
> &
  Partial<Pick<Pedido, 'moneda'>>;
export type PartidaPedidoVista = Pick<
  PedidoPartida,
  | 'id'
  | 'descripcion'
  | 'unidad'
  | 'cantidad'
  | 'precio_unitario'
  | 'precio_incluye_iva'
  | 'descuento_pct'
  | 'tasa_impuesto'
  | 'exento'
  | 'total_partida'
  | 'cantidad_surtida'
>;
@Component({
  selector: 'nu-pedido-detalle',
  imports: [
    EstadoLocalComponent,
    RouterLink,
    EstadoEtiquetaComponent,
    ImporteComponent,
    TotalesCotizacionComponent,
  ],
  templateUrl: './pedido-detalle.component.html',
  styleUrl: './cotizacion-detalle.component.css',
})
export class PedidoDetalleComponent {
  readonly pendiente = input(false);
  readonly revisar = input(false);
  readonly folioLocal = input(false);
  readonly cabecera = input.required<CabeceraPedidoVista>();
  readonly partidas = input.required<readonly PartidaPedidoVista[]>();
  readonly clienteNombre = input.required<string>();
  readonly fecha = fechaDocumento;
  iva(p: PartidaPedidoVista) {
    return p.exento
      ? 'Exento'
      : p.tasa_impuesto === '0.1600'
        ? 'IVA 16 %'
        : p.tasa_impuesto === '0.0800'
          ? 'IVA 8 %'
          : 'IVA 0 %';
  }
}
