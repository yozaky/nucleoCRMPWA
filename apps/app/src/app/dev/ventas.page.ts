import { Component, signal } from '@angular/core';
import { IonContent } from '@ionic/angular';
import { calcularPartida, calcularTotales } from 'shared';
import { CotizacionCabeceraComponent } from '../features/ventas/cotizacion-cabecera.component.js';
import { crearCabeceraBorrador } from '../features/ventas/cabecera-borrador.js';
import { CotizacionPartidasComponent } from '../features/ventas/cotizacion-partidas.component.js';
import { SelectorProductoCotizacionComponent } from '../features/ventas/selector-producto-cotizacion.component.js';
import {
  partidaDesdeProducto,
  type ProductoParaCotizar,
} from '../features/ventas/producto-cotizacion.js';
import {
  crearPartidasBorrador,
  crearPartidaBorrador,
} from '../features/ventas/partidas-borrador.js';
import {
  CotizacionDetalleComponent,
  type CabeceraCotizacionVista,
  type PartidaCotizacionVista,
} from '../features/ventas/cotizacion-detalle.component.js';
import { CotizacionesListaComponent } from '../features/ventas/cotizaciones-lista.component.js';
import type { CotizacionFila, FiltroCotizaciones } from '../features/ventas/presentacion-ventas.js';
@Component({
  selector: 'nu-ventas-diseno',
  imports: [
    IonContent,
    CotizacionesListaComponent,
    CotizacionDetalleComponent,
    CotizacionCabeceraComponent,
    CotizacionPartidasComponent,
    SelectorProductoCotizacionComponent,
  ],
  template: `<ion-content
    ><main class="ventas">
      <h1>Diseño de cotizaciones</h1>
      <p>Vista de desarrollo. Datos sintéticos.</p>
      <nu-cotizaciones-lista
        [filas]="filas"
        [pendientes]="[filas[0]!.id]"
        [filtro]="filtro()"
        (filtros)="filtro.set($event)"
      />
      <nu-cotizacion-detalle
        [cabecera]="cabecera"
        [partidas]="partidas"
        clienteNombre="Abarrotes de ejemplo"
        [pendiente]="true"
        [folioLocal]="true"
      />
      <nu-cotizacion-cabecera [formulario]="formulario" [clientes]="clientes" />
      <nu-cotizacion-partidas
        [formulario]="editorPartidas"
        (elegirProducto)="selectorAbierto.set(true)"
      />
      <nu-selector-producto-cotizacion
        [abierto]="selectorAbierto()"
        [productos]="productos"
        (cerrar)="selectorAbierto.set(false)"
        (seleccion)="agregarProducto($event)"
      /></main
  ></ion-content>`,
  styleUrl: '../features/ventas/ventas.css',
})
export class VentasDisenoPage {
  readonly selectorAbierto = signal(false);
  readonly productos: readonly ProductoParaCotizar[] = [
    {
      id: '019a0000-0000-7000-8000-000000000004',
      nombre: 'Producto de ejemplo',
      sku: 'DEMO-01',
      activo: true,
      unidad: 'pieza',
      precio: '100.00',
      precio_incluye_iva: false,
      impuesto_id: null,
      tasa_impuesto: '0.1600',
      exento: false,
    },
  ];
  agregarProducto(p: ProductoParaCotizar) {
    this.editorPartidas.push(crearPartidaBorrador(partidaDesdeProducto(p)));
    this.selectorAbierto.set(false);
  }
  readonly editorPartidas = crearPartidasBorrador([
    {
      descripcion: 'Servicio de ejemplo',
      unidad: 'servicio',
      cantidad: '1',
      precio_unitario: '100',
    },
  ]);
  readonly formulario = crearCabeceraBorrador();
  readonly clientes = [
    { id: '019a0000-0000-7000-8000-000000000003', nombre: 'Abarrotes de ejemplo' },
  ];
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
    folio: 'Borrador local',
    estado: 'borrador',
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
      folio: 'Borrador local',
      cliente_nombre: 'Abarrotes de ejemplo',
      estado: 'borrador',
      fecha_emision: '2026-10-21',
      vigencia_hasta: '2026-10-31',
      total: '1234.50',
    },
  ];
}
