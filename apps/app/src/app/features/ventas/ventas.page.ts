import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonContent, IonItem, IonLabel, IonList } from '@ionic/angular';

@Component({
  selector: 'nu-ventas',
  imports: [RouterLink, IonContent, IonItem, IonLabel, IonList],
  template: `<ion-content
    ><main class="ventas">
      <header>
        <h1>Ventas</h1>
        <p class="ayuda">Prepara una cotización para tu cliente.</p>
      </header>
      <ion-list aria-label="Documentos de venta">
        <ion-item routerLink="cotizaciones" [button]="true" [detail]="true" lines="full">
          <ion-label
            ><h2>Cotizaciones</h2>
            <p>Consulta propuestas y prepara tus precios.</p></ion-label
          >
        </ion-item>
      </ion-list>
    </main></ion-content
  >`,
  styleUrl: './ventas.css',
})
export class VentasPage {}
