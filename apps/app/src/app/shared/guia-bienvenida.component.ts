import { Component, inject } from '@angular/core';
import { IonButton, IonContent, IonIcon, IonModal } from '@ionic/angular';
import { GuiaBienvenidaService, type PasoGuia } from '../core/guia-bienvenida.service.js';
import { MotionModalDirective } from './motion-ui.js';

@Component({
  selector: 'nu-guia-bienvenida',
  standalone: true,
  imports: [IonButton, IonContent, IonIcon, IonModal, MotionModalDirective],
  template: `
    <ion-modal
      nuMotionModal
      aria-label="Bienvenido a Núcleo"
      [isOpen]="guia.visible()"
      (didDismiss)="guia.cerrar()"
      class="modal-guia-bienvenida"
    >
      <ng-template>
        <div class="nu-modal-cabecera">
          <div class="nu-modal-titulo-bloque">
            <span class="nu-modal-icono" aria-hidden="true">
              <ion-icon name="home-outline" />
            </span>
            <div>
              <h2 id="titulo-guia" class="nu-modal-titulo">Bienvenido a Núcleo</h2>
              <p class="nu-modal-subtitulo">Configura tu negocio en pocos pasos</p>
            </div>
          </div>
          <button
            type="button"
            class="nu-modal-cerrar"
            (click)="guia.omitir()"
            aria-label="Cerrar guía"
          >
            <ion-icon name="close-outline" aria-hidden="true" />
          </button>
        </div>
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
                      <h3 class="paso-titulo">{{ paso.titulo }}</h3>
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
      --width: min(94vw, 620px);
      --height: min(88vh, 680px);
      --border-radius: var(--oui-r);
    }
    .contenido-modal {
      --background: var(--nu-bg);
      --color: var(--nu-text);
    }
    .cuerpo-guia {
      padding: 20px 22px 28px;
    }
    .descripcion-guia {
      margin: 0 0 16px;
      font-size: var(--nu-font-14);
      color: var(--nu-text-muted);
      line-height: 1.45;
    }
    .lista-pasos {
      display: grid;
      gap: 12px;
      margin-bottom: 20px;
    }
    .tarjeta-paso {
      display: flex;
      flex-direction: column;
      padding: 16px;
      border: 1px solid var(--nu-borde-suave);
      border-radius: var(--oui-rc);
      background: var(--nu-surface);
      box-shadow: var(--nu-sombra-suave);
      transition:
        transform var(--oui-t2) var(--oui-spring),
        border-color var(--oui-t2) var(--oui-emph);
    }
    .tarjeta-paso:hover {
      border-color: var(--nu-primary);
      background: var(--nu-surface);
      box-shadow: var(--nu-sombra-suave);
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
