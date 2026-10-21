import { Component, signal } from '@angular/core';
import { IonContent } from '@ionic/angular';
import { calcularPartida, calcularTotales } from 'shared';
import {
  CotizacionDetalleComponent,
  type CabeceraCotizacionVista,
  type PartidaCotizacionVista,
} from '../features/ventas/cotizacion-detalle.component.js';
import { CotizacionesListaComponent } from '../features/ventas/cotizaciones-lista.component.js';
import type { CotizacionFila, FiltroCotizaciones } from '../features/ventas/presentacion-ventas.js';
@Component({
  selector: 'nu-ventas-diseno',
  imports: [IonContent, CotizacionesListaComponent, CotizacionDetalleComponent],
  template: `<ion-content
    ><main class="ventas">
      <h1>Diseño de cotizaciones</h1>
      <p>Vista de desarrollo. Datos sintéticos.</p>
      <nu-cotizaciones-lista [filas]="filas" [filtro]="filtro()" (filtros)="filtro.set($event)" />
      <nu-cotizacion-detalle
        [cabecera]="cabecera"
        [partidas]="partidas"
        clienteNombre="Abarrotes de ejemplo"
      /></main
  ></ion-content>`,
  styleUrl: '../features/ventas/ventas.css',
})
export class VentasDisenoPage {
  readonly partidas: readonly PartidaCotizacionVista[] = [
    {
      ...calcularPartida({
        cantidad: '10',
        precio_unitario: '100',
        precio_incluye_iva: false,
        descuento_pct: '0',
        tasa_impuesto: '0.16',
      }),
      id: '019a0000-0000-7000-8000-000000000002',
      descripcion: 'Servicio de ejemplo',
      unidad: 'servicio',
    },
  ];
  readonly cabecera: CabeceraCotizacionVista = {
    folio: 'COT-000042',
    estado: 'enviada',
    fecha_emision: '2026-10-21',
    vigencia_hasta: '2026-10-31',
    condiciones: 'Pago al entregar.',
    notas_internas: null,
    ...calcularTotales(this.partidas),
  };
  readonly filtro = signal<FiltroCotizaciones>({ q: '', estado: '' });
  readonly filas: readonly CotizacionFila[] = [
    {
      id: '019a0000-0000-7000-8000-000000000001',
      folio: 'COT-000042',
      cliente_nombre: 'Abarrotes de ejemplo',
      estado: 'enviada',
      fecha_emision: '2026-10-21',
      vigencia_hasta: '2026-10-31',
      total: '1234.50',
    },
  ];
}
