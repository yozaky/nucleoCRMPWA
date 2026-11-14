import { Component, inject } from '@angular/core';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonModal,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { GuiaBienvenidaService, type PasoGuia } from '../core/guia-bienvenida.service.js';

@Component({
  selector: 'nu-guia-bienvenida',
  standalone: true,
  imports: [IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonModal, IonTitle, IonToolbar],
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
            <div class="lista-pasos" role="list" aria-label="Pasos iniciales de configuración">
              @for (paso of guia.pasos; track paso.id; let i = $index) {
                <div class="tarjeta-paso item-paso" role="listitem">
                  <div class="paso-principal">
                    <div class="icono-contenedor" aria-hidden="true">
                      <ion-icon [name]="paso.icono" class="icono-paso" />
                    </div>
                    <div class="paso-info">
                      <span class="paso-numero">
                        Paso {{ i + 1 }}
                        @if (guia.completados()[paso.id]) {
                          <span class="paso-listo">Listo</span>
                        }
                      </span>
                      <h2 class="paso-titulo">{{ paso.titulo }}</h2>
                      <p class="paso-desc">{{ paso.descripcion }}</p>
                    </div>
                  </div>
                  <div class="paso-pie">
                    <ion-button
                      fill="outline"
                      size="small"
                      class="boton-accion-paso"
                      (click)="ejecutarPaso(paso)"
                    >
                      {{ paso.accionTexto }}
                    </ion-button>
                  </div>
                </div>
              }
            </div>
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
      --max-width: 580px;
      --max-height: 90vh;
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
      --padding-bottom: var(--nu-space-24);
    }
    .cuerpo-guia {
      padding: var(--nu-space-16);
      padding-bottom: var(--nu-space-32);
    }
    .descripcion-guia {
      margin: 0 0 var(--nu-space-16) 0;
      font-size: var(--nu-font-14);
      color: var(--nu-text-muted);
      line-height: 1.45;
    }
    .lista-pasos {
      background: var(--nu-surface);
      padding: 0;
      border: 1px solid var(--nu-border);
      border-radius: var(--nu-radius-control, 6px);
      margin-bottom: var(--nu-space-24);
      overflow: hidden;
    }
    .tarjeta-paso {
      display: flex;
      flex-direction: column;
      padding: var(--nu-space-16);
      border-bottom: 1px solid var(--nu-border);
      background: var(--nu-surface);
    }
    .tarjeta-paso:last-child {
      border-bottom: none;
    }
    .paso-principal {
      display: flex;
      align-items: flex-start;
      gap: var(--nu-space-12);
      min-width: 0;
    }
    .icono-contenedor {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 40px;
      height: 40px;
      flex-shrink: 0;
      border-radius: var(--nu-radius-control, 6px);
      background: var(--nu-primary-soft);
      color: var(--nu-primary);
    }
    .icono-paso {
      font-size: 20px;
      color: var(--nu-primary);
    }
    .paso-info {
      flex: 1;
      min-width: 0;
    }
    .paso-listo {
      margin-inline-start: 8px;
      padding: 2px 8px;
      border: 1px solid var(--nu-success);
      border-radius: 999px;
      font-size: 12px;
      color: var(--nu-success);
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
      line-height: 1.35;
      overflow-wrap: break-word;
    }
    .paso-desc {
      font-size: var(--nu-font-14);
      color: var(--nu-text-muted);
      margin: 0;
      line-height: 1.45;
      overflow-wrap: break-word;
    }
    .paso-pie {
      display: flex;
      justify-content: flex-end;
      margin-top: var(--nu-space-12);
      padding-inline-start: calc(40px + var(--nu-space-12));
    }
    .boton-accion-paso {
      --color: var(--nu-primary);
      --border-color: var(--nu-border);
      font-weight: 500;
      margin: 0;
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
      line-height: 1.4;
    }
    @media (min-width: 600px) {
      .tarjeta-paso {
        flex-direction: row;
        align-items: center;
        justify-content: space-between;
      }
      .paso-principal {
        flex: 1;
        min-width: 0;
      }
      .paso-pie {
        margin-top: 0;
        margin-inline-start: var(--nu-space-16);
        padding-inline-start: 0;
        flex-shrink: 0;
      }
    }
  `,
})
export class GuiaBienvenidaComponent {
  readonly guia = inject(GuiaBienvenidaService);

  ejecutarPaso(paso: PasoGuia): void {
    void this.guia.irAPaso(paso);
  }
}
