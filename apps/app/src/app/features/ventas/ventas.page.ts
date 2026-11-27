import { Component, computed, inject } from '@angular/core';
import { AccesoService } from '../../core/acceso.service.js';
import { RouterLink } from '@angular/router';
import { IonContent, IonIcon, IonItem, IonLabel, IonList } from '@ionic/angular';
import { MotionCascadaDirective, MotionEntradaDirective } from '../../shared/motion-ui.js';

@Component({
  selector: 'nu-ventas',
  imports: [
    RouterLink,
    IonContent,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    MotionEntradaDirective,
    MotionCascadaDirective,
  ],
  template: `<ion-content
    ><main class="ventas directorio-ventas">
      <header class="encabezado-documentos" nuMotionEntrada>
        <div>
          <h1>Ventas</h1>
          <p class="ayuda">Cotiza, da seguimiento a los pedidos y consulta las ventas emitidas.</p>
        </div>
      </header>
      <ion-list class="tipos-documento" aria-label="Documentos de venta" nuMotionCascada>
        @if (cotizaciones()) {
          <ion-item routerLink="cotizaciones" [button]="true" [detail]="true" lines="full">
            <ion-icon slot="start" name="document-text-outline" aria-hidden="true" />
            <ion-label
              ><h2>Cotizaciones</h2>
              <p>Crea y envía propuestas de precios.</p></ion-label
            >
          </ion-item>
          <ion-item routerLink="pedidos" [button]="true" [detail]="true" lines="full">
            <ion-icon slot="start" name="cube-outline" aria-hidden="true" />
            <ion-label
              ><h2>Pedidos</h2>
              <p>Revisa qué falta por confirmar o surtir.</p></ion-label
            >
          </ion-item>
        }
        <ion-item routerLink="notas-venta" [button]="true" [detail]="true" lines="full">
          <ion-icon slot="start" name="receipt-outline" aria-hidden="true" />
          <ion-label
            ><h2>Notas de venta</h2>
            <p>Consulta ventas emitidas y el saldo de cada nota.</p></ion-label
          >
        </ion-item>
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
