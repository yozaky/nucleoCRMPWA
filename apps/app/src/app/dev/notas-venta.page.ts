import { Component, signal } from '@angular/core';
import { IonContent } from '@ionic/angular';
import { NotasVentaListaComponent } from '../features/ventas/notas-venta-lista.component.js';
import type { NotaVentaFila, FiltroNotasVenta } from '../features/ventas/presentacion-ventas.js';
@Component({
  selector: 'nu-notas-venta-diseno',
  imports: [IonContent, NotasVentaListaComponent],
  template: `<ion-content
    ><main class="ventas">
      <h1>Diseño de notas de venta</h1>
      <p>Vista de desarrollo. Datos sintéticos.</p>
      <nu-notas-venta-lista
        [filas]="filas"
        [filtro]="filtro()"
        (filtros)="filtro.set($event)"
      /></main
  ></ion-content>`,
  styleUrl: '../features/ventas/ventas.css',
})
export class NotasVentaDisenoPage {
  readonly filtro = signal<FiltroNotasVenta>({ q: '', estado: '' });
  readonly filas: readonly NotaVentaFila[] = [
    {
      id: '019a0000-0000-7000-8000-000000000001',
      folio: 'NV-000042',
      cliente_nombre: 'Papelería de ejemplo',
      estado: 'emitida',
      fecha_emision: '2026-10-21',
      fecha_vencimiento: '2026-10-31',
      total: '1160.00',
      saldo: '580.00',
      estatus_cobro: 'parcial',
    },
  ];
}
