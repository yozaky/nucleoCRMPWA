import { Component, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonContent } from '@ionic/angular';
import type { NotaVentaDetalle } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { RedService } from '../../core/red.service.js';
import { ApiError } from '../../core/api-error.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { ClienteNotasVenta } from './cliente-notas-venta.js';
import { NotaVentaDetalleComponent } from './nota-venta-detalle.component.js';
@Component({
  selector: 'nu-nota-venta',
  imports: [RouterLink, IonButton, IonContent, EsqueletoListaComponent, NotaVentaDetalleComponent],
  providers: [ClienteNotasVenta],
  template: `<ion-content
    ><main class="ventas">
      <a routerLink="/ventas/notas-venta">Volver a notas de venta</a>
      @if (cargando()) {
        <h1>Nota de venta</h1>
        <nu-esqueleto-lista [filas]="5" />
      } @else if (error()) {
        <h1>Nota de venta</h1>
        <p role="alert">{{ error() }}</p>
        <ion-button fill="outline" (click)="recargar()">Volver a intentar</ion-button>
      } @else if (datos(); as d) {
        <nu-nota-venta-detalle
          [cabecera]="d.nota_venta"
          [partidas]="d.partidas"
          [clienteNombre]="d.cliente_nombre"
        />
        <div class="acciones">
          <a [routerLink]="['/clientes', d.nota_venta.cliente_id]">Consultar cliente</a>
          @if (verOrigen() && d.nota_venta.pedido_id) {
            <a [routerLink]="['/ventas/pedidos', d.nota_venta.pedido_id]"
              >Consultar pedido de origen</a
            >
          }
          @if (verOrigen() && d.nota_venta.cotizacion_id) {
            <a [routerLink]="['/ventas/cotizaciones', d.nota_venta.cotizacion_id]"
              >Consultar cotización de origen</a
            >
          }
          <ion-button fill="outline" (click)="recargar()">Actualizar nota</ion-button>
        </div>
      }
    </main></ion-content
  >`,
  styleUrl: './ventas.css',
})
export class NotaVentaPage {
  readonly id = input.required<string>();
  private readonly cliente = inject(ClienteNotasVenta);
  private readonly acceso = inject(AccesoService);
  private readonly red = inject(RedService);
  readonly datos = signal<NotaVentaDetalle | null>(null);
  readonly cargando = signal(true);
  readonly error = signal('');
  private readonly revision = signal(0);
  verOrigen() {
    return this.acceso.sesion()?.perfil.membresia.rol !== 'caja_almacen';
  }
  constructor() {
    effect((limpiar) => {
      const id = this.id();
      this.revision();
      this.acceso.sesion();
      this.acceso.local();
      this.red.enLinea();
      let vigente = true;
      this.datos.set(null);
      this.cargando.set(true);
      this.error.set('');
      void this.cliente
        .consultar(id)
        .then((d) => {
          if (vigente) this.datos.set(d);
        })
        .catch((e) => {
          if (vigente)
            this.error.set(
              e instanceof ApiError
                ? e.message
                : 'No se pudo abrir la nota. Revisa el enlace o vuelve a intentar.',
            );
        })
        .finally(() => {
          if (vigente) this.cargando.set(false);
        });
      limpiar(() => {
        vigente = false;
      });
    });
  }
  ionViewWillEnter() {
    this.recargar();
  }
  recargar() {
    this.revision.update((n) => n + 1);
  }
}
