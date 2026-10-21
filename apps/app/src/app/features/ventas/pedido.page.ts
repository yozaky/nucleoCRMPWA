import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonContent } from '@ionic/angular';
import type { PedidoDetalle } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { RedService } from '../../core/red.service.js';
import { ApiError } from '../../core/api-error.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { ClientePedidos, ESCRITURA_PEDIDOS } from './cliente-pedidos.js';
import { ClienteCotizaciones } from './cliente-cotizaciones.js';
import { PedidoDetalleComponent } from './pedido-detalle.component.js';
@Component({
  selector: 'nu-pedido',
  imports: [RouterLink, IonButton, IonContent, EsqueletoListaComponent, PedidoDetalleComponent],
  providers: [ClientePedidos, ClienteCotizaciones],
  template: `<ion-content
    ><main class="ventas">
      <a routerLink="/ventas/pedidos">Volver a pedidos</a>
      @if (cargando()) {
        <h1>Pedido</h1>
        <nu-esqueleto-lista [filas]="5" />
      } @else if (error()) {
        <h1>Pedido</h1>
        <p role="alert">{{ error() }}</p>
        <ion-button fill="outline" (click)="recargar()">Volver a intentar</ion-button>
      } @else if (datos(); as d) {
        @if (!escritura()) {
          <p class="ayuda">Tu cuenta permite consultar pedidos, sin guardar cambios.</p>
        }
        <nu-pedido-detalle
          [cabecera]="d.pedido"
          [partidas]="d.partidas"
          [clienteNombre]="d.cliente_nombre"
        />
        <div class="acciones">
          <a [routerLink]="['/clientes', d.pedido.cliente_id]">Consultar cliente</a
          ><ion-button fill="outline" (click)="recargar()">Actualizar pedido</ion-button>
        </div>
      }
    </main></ion-content
  >`,
  styleUrl: './ventas.css',
})
export class PedidoPage {
  readonly id = input.required<string>();
  private readonly cliente = inject(ClientePedidos);
  private readonly acceso = inject(AccesoService);
  private readonly red = inject(RedService);
  readonly escritura = computed(() => this.acceso.permite(ESCRITURA_PEDIDOS));
  readonly datos = signal<PedidoDetalle | null>(null);
  readonly cargando = signal(true);
  readonly error = signal('');
  private readonly revision = signal(0);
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
                : 'No se pudo abrir el pedido. Revisa el enlace o vuelve a intentar.',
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
