import { Component, inject } from '@angular/core';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonModal,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { GuiaBienvenidaService, type PasoGuia } from '../core/guia-bienvenida.service.js';

@Component({
  selector: 'nu-guia-bienvenida',
  standalone: true,
  imports: [
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonModal,
    IonTitle,
    IonToolbar,
  ],
  template: `
    <ion-modal [isOpen]="guia.visible()" (didDismiss)="guia.cerrar()" class="modal-guia-bienvenida">
      <ng-template>
        <ion-header class="cabecera-modal">
          <ion-toolbar>
            <ion-title id="titulo-guia">Bienvenido a Núcleo</ion-title>
            <ion-buttons slot="end">
              <ion-button
                (click)="guia.omitir()"
                aria-label="Cerrar guía"
                class="boton-cerrar-guia"
              >
                <ion-icon name="close-outline" slot="icon-only" aria-hidden="true" />
              </ion-button>
            </ion-buttons>
          </ion-toolbar>
        </ion-header>
        <ion-content class="contenido-modal">
          <div class="cuerpo-guia" role="region" aria-labelledby="titulo-guia">
            <p id="desc-guia" class="descripcion-guia">
              Pasos clave para configurar y poner en marcha tu negocio en la aplicación.
            </p>
            <ion-list
              lines="full"
              class="lista-pasos"
              aria-label="Pasos iniciales de configuración"
            >
              @for (paso of guia.pasos; track paso.id; let i = $index) {
                <ion-item class="item-paso">
                  <div class="icono-contenedor" slot="start">
                    <ion-icon [name]="paso.icono" aria-hidden="true" class="icono-paso" />
                  </div>
                  <ion-label class="texto-paso">
                    <span class="paso-numero">Paso {{ i + 1 }}</span>
                    <h2 class="paso-titulo">{{ paso.titulo }}</h2>
                    <p class="paso-desc">{{ paso.descripcion }}</p>
                  </ion-label>
                  <ion-button
                    slot="end"
                    fill="outline"
                    size="small"
                    class="boton-accion-paso"
                    (click)="ejecutarPaso(paso)"
                  >
                    {{ paso.accionTexto }}
                  </ion-button>
                </ion-item>
              }
            </ion-list>
            <div class="pie-guia">
              <ion-button fill="clear" class="boton-omitir" (click)="guia.omitir()">
                Omitir guía por ahora
              </ion-button>
              <p class="nota-ajustes">
                Puedes volver a consultar esta guía en cualquier momento desde Ajustes.
              </p>
            </div>
          </div>
        </ion-content>
      </ng-template>
    </ion-modal>
  `,
  styles: `
    .modal-guia-bienvenida {
      --max-width: 600px;
      --max-height: 85vh;
      --border-radius: var(--nu-radius-modal, 8px);
      --border-width: 1px;
      --border-color: var(--nu-border);
    }
    .cabecera-modal ion-toolbar {
      --background: var(--nu-surface);
      --color: var(--nu-text);
      --border-color: var(--nu-border);
      border-bottom: 1px solid var(--nu-border);
    }
    .contenido-modal {
      --background: var(--nu-surface);
      --color: var(--nu-text);
    }
    .cuerpo-guia {
      padding: var(--nu-space-16) var(--nu-space-24);
    }
    .descripcion-guia {
      margin: 0 0 var(--nu-space-16) 0;
      font-size: var(--nu-font-14);
      color: var(--nu-text-muted);
      line-height: 1.45;
    }
    .lista-pasos {
      background: transparent;
      padding: 0;
      border: 1px solid var(--nu-border);
      border-radius: var(--nu-radius-control, 6px);
      margin-bottom: var(--nu-space-24);
    }
    .item-paso {
      --background: var(--nu-surface);
      --color: var(--nu-text);
      --padding-start: var(--nu-space-16);
      --padding-end: var(--nu-space-16);
      --padding-top: var(--nu-space-12);
      --padding-bottom: var(--nu-space-12);
    }
    .icono-contenedor {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 40px;
      height: 40px;
      border-radius: var(--nu-radius-control, 6px);
      background: var(--nu-primary-soft);
      color: var(--nu-primary);
      margin-inline-end: var(--nu-space-16);
    }
    .icono-paso {
      font-size: 20px;
      color: var(--nu-primary);
    }
    .texto-paso {
      margin: 0;
    }
    .paso-numero {
      display: block;
      font-size: var(--nu-font-12);
      font-weight: 600;
      color: var(--nu-text-muted);
      text-transform: uppercase;
      letter-spacing: 0.5px;
      margin-bottom: var(--nu-space-2);
    }
    .paso-titulo {
      font-size: var(--nu-font-16);
      font-weight: 600;
      color: var(--nu-text);
      margin: 0 0 var(--nu-space-4) 0;
    }
    .paso-desc {
      font-size: var(--nu-font-14);
      color: var(--nu-text-muted);
      margin: 0;
      line-height: 1.35;
    }
    .boton-accion-paso {
      --color: var(--nu-primary);
      --border-color: var(--nu-border);
      font-weight: 500;
      margin-inline-start: var(--nu-space-8);
      white-space: nowrap;
    }
    .boton-accion-paso:hover {
      --background: var(--nu-primary-soft);
      --border-color: var(--nu-primary);
    }
    .pie-guia {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--nu-space-8);
      text-align: center;
      padding-top: var(--nu-space-8);
    }
    .boton-omitir {
      --color: var(--nu-text-muted);
      font-size: var(--nu-font-14);
    }
    .boton-omitir:hover {
      --color: var(--nu-text);
    }
    .nota-ajustes {
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
      margin: 0;
    }
  `,
})
export class GuiaBienvenidaComponent {
  readonly guia = inject(GuiaBienvenidaService);

  ejecutarPaso(paso: PasoGuia): void {
    void this.guia.irAPaso(paso);
  }
}
