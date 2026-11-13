import { Component, computed, inject } from '@angular/core';
import { AccesoService } from '../../core/acceso.service.js';
import { RouterLink } from '@angular/router';
import { IonContent, IonItem, IonLabel, IonList } from '@ionic/angular';

@Component({
  selector: 'nu-ventas',
  imports: [RouterLink, IonContent, IonItem, IonLabel, IonList],
  template: `<ion-content
    ><main class="ventas">
      <header>
        <h1>Ventas</h1>
        <p class="ayuda">Consulta los documentos de venta de tus clientes.</p>
      </header>
      <ion-list aria-label="Documentos de venta">
        <ion-item routerLink="notas-venta" [button]="true" [detail]="true" lines="full">
          <ion-label
            ><h2>Notas de venta</h2>
            <p>Registra ventas directas y controla los cobros pendientes.</p></ion-label
          >
        </ion-item>
        @if (cotizaciones()) {
          <ion-item routerLink="pedidos" [button]="true" [detail]="true" lines="full">
            <ion-label
              ><h2>Pedidos</h2>
              <p>Gestiona las solicitudes de clientes antes de su entrega.</p></ion-label
            >
          </ion-item>
          <ion-item routerLink="cotizaciones" [button]="true" [detail]="true" lines="full">
            <ion-label
              ><h2>Cotizaciones</h2>
              <p>Crea y envía propuestas de precios.</p></ion-label
            >
          </ion-item>
        }
      </ion-list>
    </main></ion-content
  >`,
  styleUrl: './ventas.css',
})
export class VentasPage {
  private readonly acceso = inject(AccesoService);
  readonly cotizaciones = computed(
    () =>
      (this.acceso.sesion()?.perfil ?? this.acceso.local())?.membresia.rol !== 'caja_almacen' &&
      this.acceso.permite({ permiso: 'clientes.ver' }),
  );
}
