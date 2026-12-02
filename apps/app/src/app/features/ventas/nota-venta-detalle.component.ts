import { Component, input } from '@angular/core';
import { EstadoLocalComponent } from '../../shared/estado-local.component.js';
import type { NotaVentaDetalle } from 'shared';
import type { PartidaCotizacionVista } from './cotizacion-detalle.component.js';
import { EstadoEtiquetaComponent } from '../../shared/estado-etiqueta.component.js';
import { ImporteComponent } from '../../shared/importe.component.js';
import { TotalesCotizacionComponent } from './totales-cotizacion.component.js';
import { fechaDocumento } from './presentacion-ventas.js';
export type CabeceraNotaVentaVista = Pick<
  NotaVentaDetalle['nota_venta'],
  | 'folio'
  | 'estado'
  | 'fecha_emision'
  | 'fecha_vencimiento'
  | 'condicion_pago'
  | 'subtotal'
  | 'descuento_total'
  | 'impuestos_total'
  | 'total'
  | 'notas'
  | 'saldo'
  | 'total_pagado'
  | 'estatus_cobro'
  | 'motivo_cancelacion'
> &
  Partial<Pick<NotaVentaDetalle['nota_venta'], 'moneda'>>;
export type PartidaNotaVentaVista = PartidaCotizacionVista;
@Component({
  selector: 'nu-nota-venta-detalle',
  imports: [
    EstadoLocalComponent,
    EstadoEtiquetaComponent,
    ImporteComponent,
    TotalesCotizacionComponent,
  ],
  templateUrl: './nota-venta-detalle.component.html',
  styleUrl: './cotizacion-detalle.component.css',
})
export class NotaVentaDetalleComponent {
  readonly pendiente = input(false);
  readonly revisar = input(false);
  readonly folioLocal = input(false);
  readonly cabecera = input.required<CabeceraNotaVentaVista>();
  readonly partidas = input.required<readonly PartidaNotaVentaVista[]>();
  readonly clienteNombre = input.required<string>();
  readonly fecha = fechaDocumento;
  iva(p: PartidaNotaVentaVista) {
    return p.exento
      ? 'Exento'
      : p.tasa_impuesto === '0.1600'
        ? 'IVA 16 %'
        : p.tasa_impuesto === '0.0800'
          ? 'IVA 8 %'
          : 'IVA 0 %';
  }
}
