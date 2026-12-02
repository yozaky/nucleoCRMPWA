import { Component, input } from '@angular/core';
import { EstadoLocalComponent } from '../../shared/estado-local.component.js';
import type { Cotizacion, CotizacionPartida } from 'shared';
import { EstadoEtiquetaComponent } from '../../shared/estado-etiqueta.component.js';
import { ImporteComponent } from '../../shared/importe.component.js';
import { TotalesCotizacionComponent } from './totales-cotizacion.component.js';
import { fechaDocumento } from './presentacion-ventas.js';
export type CabeceraCotizacionVista = Pick<
  Cotizacion,
  | 'folio'
  | 'estado'
  | 'fecha_emision'
  | 'vigencia_hasta'
  | 'subtotal'
  | 'impuestos_total'
  | 'total'
  | 'descuento_total'
  | 'condiciones'
  | 'notas_internas'
> &
  Partial<Pick<Cotizacion, 'moneda'>>;
export type PartidaCotizacionVista = Pick<
  CotizacionPartida,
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
>;
@Component({
  selector: 'nu-cotizacion-detalle',
  imports: [
    EstadoLocalComponent,
    EstadoEtiquetaComponent,
    ImporteComponent,
    TotalesCotizacionComponent,
  ],
  templateUrl: './cotizacion-detalle.component.html',
  styleUrl: './cotizacion-detalle.component.css',
})
export class CotizacionDetalleComponent {
  readonly pendiente = input(false);
  readonly revisar = input(false);
  readonly folioLocal = input(false);
  readonly cabecera = input.required<CabeceraCotizacionVista>();
  readonly partidas = input.required<readonly PartidaCotizacionVista[]>();
  readonly clienteNombre = input.required<string>();
  readonly fecha = fechaDocumento;
  iva(p: PartidaCotizacionVista) {
    return p.exento
      ? 'Exento'
      : p.tasa_impuesto === '0.1600'
        ? 'IVA 16 %'
        : p.tasa_impuesto === '0.0800'
          ? 'IVA 8 %'
          : 'IVA 0 %';
  }
}
