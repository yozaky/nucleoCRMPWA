import { NotaVentaCabeceraComponent } from '../features/ventas/nota-venta-cabecera.component.js';
import { NotaVentaAccionesComponent } from '../features/ventas/nota-venta-acciones.component.js';
import { crearCabeceraNota } from '../features/ventas/cabecera-nota.js';
import { CotizacionPartidasComponent } from '../features/ventas/cotizacion-partidas.component.js';
import { crearPartidasBorrador } from '../features/ventas/partidas-borrador.js';
import {
  NotaVentaDetalleComponent,
  type CabeceraNotaVentaVista,
  type PartidaNotaVentaVista,
} from '../features/ventas/nota-venta-detalle.component.js';
import { calcularPartida, calcularTotales } from 'shared';
import { Component, signal } from '@angular/core';
import { IonContent } from '@ionic/angular';
import { NotasVentaListaComponent } from '../features/ventas/notas-venta-lista.component.js';
import type { NotaVentaFila, FiltroNotasVenta } from '../features/ventas/presentacion-ventas.js';
@Component({
  selector: 'nu-notas-venta-diseno',
  imports: [
    NotaVentaCabeceraComponent,
    NotaVentaAccionesComponent,
    CotizacionPartidasComponent,
    NotaVentaDetalleComponent,
    IonContent,
    NotasVentaListaComponent,
  ],
  template: `<ion-content
    ><main class="ventas">
      <h1>Diseño de notas de venta</h1>
      <p>Vista de desarrollo. Datos sintéticos.</p>
      <nu-notas-venta-lista
        [filas]="filas"
        [pendientes]="pendientes"
        [revisar]="pendientes"
        [filtro]="filtro()"
        (filtros)="filtro.set($event)"
      /><nu-nota-venta-detalle
        [cabecera]="cabecera"
        [pendiente]="true"
        [folioLocal]="true"
        [partidas]="partidas"
        clienteNombre="Papelería de ejemplo"
      /><nu-nota-venta-acciones [puedeEmitir]="true" [puedeCancelar]="true" />
      <nu-nota-venta-cabecera
        [formulario]="formulario"
        [clientes]="clientes"
      /><nu-cotizacion-partidas
        [formulario]="editor"
        etiquetaTotales="Totales de la nota de venta"
      /></main
  ></ion-content>`,
  styleUrl: '../features/ventas/ventas.css',
})
export class NotasVentaDisenoPage {
  readonly pendientes = ['019a0000-0000-7000-8000-000000000001'];
  readonly formulario = crearCabeceraNota();
  readonly editor = crearPartidasBorrador();
  readonly clientes = [
    { id: '019a0000-0000-7000-8000-000000000003', nombre: 'Papelería de ejemplo' },
  ];
  readonly partidas: readonly PartidaNotaVentaVista[] = [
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
    },
  ];
  readonly cabecera: CabeceraNotaVentaVista = {
    folio: 'Borrador local',
    estado: 'borrador',
    fecha_emision: '2026-10-21',
    fecha_vencimiento: null,
    condicion_pago: 'credito',
    notas: 'Entrega acordada.',
    saldo: '0.00',
    total_pagado: '0.00',
    estatus_cobro: 'pendiente',
    motivo_cancelacion: null,
    ...calcularTotales(this.partidas),
  };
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
