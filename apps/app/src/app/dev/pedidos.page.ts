import { PedidoCabeceraComponent } from '../features/ventas/pedido-cabecera.component.js';
import { PedidoSurtidoComponent } from '../features/ventas/pedido-surtido.component.js';
import { crearCabeceraPedido } from '../features/ventas/cabecera-pedido.js';
import { crearPartidasBorrador } from '../features/ventas/partidas-borrador.js';
import { CotizacionPartidasComponent } from '../features/ventas/cotizacion-partidas.component.js';
import {
  PedidoDetalleComponent,
  type CabeceraPedidoVista,
  type PartidaPedidoVista,
} from '../features/ventas/pedido-detalle.component.js';
import { calcularPartida, calcularTotales } from 'shared';
import { Component, signal } from '@angular/core';
import { IonContent } from '@ionic/angular';
import { PedidosListaComponent } from '../features/ventas/pedidos-lista.component.js';
import type { PedidoFila, FiltroPedidos } from '../features/ventas/presentacion-ventas.js';
@Component({
  selector: 'nu-pedidos-diseno',
  imports: [
    PedidoSurtidoComponent,
    PedidoCabeceraComponent,
    CotizacionPartidasComponent,
    PedidoDetalleComponent,
    IonContent,
    PedidosListaComponent,
  ],
  template: `<ion-content
    ><main class="ventas">
      <h1>Diseño de pedidos</h1>
      <p>Vista de desarrollo. Datos sintéticos.</p>
      <nu-pedidos-lista
        [filas]="filas"
        [pendientes]="pendientes"
        [revisar]="pendientes"
        [filtro]="filtro()"
        (filtros)="filtro.set($event)"
      /><nu-pedido-detalle
        [cabecera]="cabecera"
        [pendiente]="true"
        [folioLocal]="true"
        [partidas]="partidas"
        clienteNombre="Papelería de ejemplo"
      /><nu-pedido-cabecera
        [formulario]="formulario"
        [clientes]="clientes"
      /><nu-cotizacion-partidas
        [formulario]="editor"
        etiquetaTotales="Totales del pedido"
      /><nu-pedido-surtido [partidas]="partidas" /></main
  ></ion-content>`,
  styleUrl: '../features/ventas/ventas.css',
})
export class PedidosDisenoPage {
  readonly pendientes = ['019a0000-0000-7000-8000-000000000001'];
  readonly formulario = crearCabeceraPedido();
  readonly editor = crearPartidasBorrador();
  readonly clientes = [
    { id: '019a0000-0000-7000-8000-000000000003', nombre: 'Papelería de ejemplo' },
  ];
  readonly partidas: readonly PartidaPedidoVista[] = [
    {
      ...calcularPartida({
        cantidad: '10',
        precio_unitario: '100',
        precio_incluye_iva: false,
        descuento_pct: '0',
        tasa_impuesto: '0.16',
      }),
      id: '019a0000-0000-7000-8000-000000000002',
      descripcion: 'Producto de ejemplo',
      unidad: 'pieza',
      cantidad_surtida: '0.000',
    },
  ];
  readonly cabecera: CabeceraPedidoVista = {
    folio: 'Borrador local',
    estado: 'borrador',
    fecha_pedido: '2026-10-21',
    entrega_estimada: '2026-10-30',
    cotizacion_id: null,
    notas: 'Entregar por la mañana.',
    motivo_cancelacion: null,
    ...calcularTotales(this.partidas),
  };
  readonly filtro = signal<FiltroPedidos>({ q: '', estado: '' });
  readonly filas: readonly PedidoFila[] = [
    {
      id: '019a0000-0000-7000-8000-000000000001',
      folio: 'Borrador local',
      cliente_nombre: 'Papelería de ejemplo',
      estado: 'borrador',
      fecha_pedido: '2026-10-21',
      entrega_estimada: '2026-10-30',
      total: '1160.00',
    },
  ];
}
