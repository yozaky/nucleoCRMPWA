import { Component, signal } from '@angular/core';
import { IonContent } from '@ionic/angular';
import { PedidosListaComponent } from '../features/ventas/pedidos-lista.component.js';
import type { PedidoFila, FiltroPedidos } from '../features/ventas/presentacion-ventas.js';
@Component({
  selector: 'nu-pedidos-diseno',
  imports: [IonContent, PedidosListaComponent],
  template: `<ion-content
    ><main class="ventas">
      <h1>Diseño de pedidos</h1>
      <p>Vista de desarrollo. Datos sintéticos.</p>
      <nu-pedidos-lista [filas]="filas" [filtro]="filtro()" (filtros)="filtro.set($event)" /></main
  ></ion-content>`,
  styleUrl: '../features/ventas/ventas.css',
})
export class PedidosDisenoPage {
  readonly filtro = signal<FiltroPedidos>({ q: '', estado: '' });
  readonly filas: readonly PedidoFila[] = [
    {
      id: '019a0000-0000-7000-8000-000000000001',
      folio: 'PED-000042',
      cliente_nombre: 'Papelería de ejemplo',
      estado: 'parcial',
      fecha_pedido: '2026-10-21',
      entrega_estimada: '2026-10-30',
      total: '1160.00',
    },
  ];
}
