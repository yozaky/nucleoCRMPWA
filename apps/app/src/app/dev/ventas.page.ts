import { Component, signal } from '@angular/core';
import { IonContent } from '@ionic/angular';
import { CotizacionesListaComponent } from '../features/ventas/cotizaciones-lista.component.js';
import type { CotizacionFila, FiltroCotizaciones } from '../features/ventas/presentacion-ventas.js';
@Component({
  selector: 'nu-ventas-diseno',
  imports: [IonContent, CotizacionesListaComponent],
  template: `<ion-content
    ><main class="ventas">
      <h1>Diseño de cotizaciones</h1>
      <p>Vista de desarrollo. Datos sintéticos.</p>
      <nu-cotizaciones-lista
        [filas]="filas"
        [filtro]="filtro()"
        (filtros)="filtro.set($event)"
      /></main
  ></ion-content>`,
  styleUrl: '../features/ventas/ventas.css',
})
export class VentasDisenoPage {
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
