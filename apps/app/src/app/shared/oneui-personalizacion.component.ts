import { Component, computed, inject } from '@angular/core';
import { IonButton, IonIcon, IonItem, IonList, IonToggle } from '@ionic/angular';
import {
  MATICES_ONE_UI,
  TemaService,
  type FondoModulo,
  type PreferenciaTema,
} from '../core/tema.service.js';

@Component({
  selector: 'nu-oneui-personalizacion',
  standalone: true,
  imports: [IonButton, IonIcon, IonItem, IonList, IonToggle],
  template: `
    <div class="oui-cfg">
      <div class="bloque">
        <p class="etiqueta">Tema</p>
        <div class="seg" role="group" aria-label="Tema One UI">
          @for (opcion of temas; track opcion.valor) {
            <button
              type="button"
              [attr.aria-pressed]="tema.preferencia() === opcion.valor"
              (click)="tema.cambiar(opcion.valor)"
            >
              {{ opcion.etiqueta }}
            </button>
          }
        </div>
      </div>

      <div class="bloque">
        <p class="etiqueta">Fondo de los módulos</p>
        <div class="seg" role="group" aria-label="Fondo de los módulos">
          @for (opcion of fondos; track opcion.valor) {
            <button
              type="button"
              [attr.aria-pressed]="tema.personalizacion().fondo === opcion.valor"
              (click)="tema.actualizarPersonalizacion({ fondo: opcion.valor })"
            >
              {{ opcion.etiqueta }}
            </button>
          }
        </div>
      </div>

      <div class="bloque">
        <p class="etiqueta">Acento y matiz</p>
        <div class="swatches" role="group" aria-label="Muestras de acento">
          @for (h of matices; track h) {
            <button
              type="button"
              [style.--h]="h"
              [attr.aria-label]="'Acento ' + h"
              [attr.aria-pressed]="
                tema.personalizacion().matizPersonalizado && tema.personalizacion().matiz === h
              "
              (click)="tema.cambiarMatiz(h)"
            ></button>
          }
        </div>
        <div class="oui-sl slider-simple" [style.--v]="porcentajeMatiz()">
          <input
            type="range"
            min="0"
            max="360"
            [value]="tema.personalizacion().matiz"
            aria-label="Matiz"
            (input)="alCambiarMatiz($event)"
          />
          <output aria-live="polite">{{ tema.personalizacion().matiz }}</output>
        </div>
      </div>

      <div class="oui-sl" [style.--v]="porcentajeRadio()">
        <p class="etiqueta-slider">Radio de esquinas</p>
        <input
          type="range"
          min="12"
          max="40"
          [value]="tema.personalizacion().radio"
          aria-label="Radio de esquinas"
          (input)="alCambiarRadio($event)"
        />
        <output aria-live="polite">{{ tema.personalizacion().radio }} px</output>
      </div>

      <div class="oui-sl" [style.--v]="porcentajeEscala()">
        <p class="etiqueta-slider">Escala de texto</p>
        <input
          type="range"
          min="90"
          max="130"
          [value]="tema.personalizacion().escalaTexto"
          aria-label="Escala de texto"
          (input)="alCambiarEscala($event)"
        />
        <output aria-live="polite">{{ tema.personalizacion().escalaTexto }} %</output>
      </div>

      <div class="oui-sl" [style.--v]="porcentajeBlur()">
        <p class="etiqueta-slider">Intensidad del blur</p>
        <input
          type="range"
          min="0"
          max="48"
          [value]="tema.personalizacion().blur"
          aria-label="Intensidad del blur"
          (input)="alCambiarBlur($event)"
        />
        <output aria-live="polite">{{ tema.personalizacion().blur }} px</output>
      </div>

      <div class="oui-sl" [style.--v]="porcentajeTransparencia()">
        <p class="etiqueta-slider">Transparencia del vidrio</p>
        <input
          type="range"
          min="20"
          max="100"
          [value]="tema.personalizacion().transparencia"
          aria-label="Transparencia del vidrio"
          (input)="alCambiarTransparencia($event)"
        />
        <output aria-live="polite">{{ tema.personalizacion().transparencia }} %</output>
      </div>

      <ion-list lines="none" class="lista-movimiento">
        <ion-item>
          <ion-toggle
            justify="space-between"
            [checked]="tema.personalizacion().reducirAnimaciones"
            (ionChange)="
              tema.actualizarPersonalizacion({ reducirAnimaciones: $event.detail.checked })
            "
          >
            Reducir animaciones
          </ion-toggle>
        </ion-item>
      </ion-list>

      <div class="pie">
        <ion-button fill="outline" (click)="tema.restablecerPersonalizacion()">
          <ion-icon slot="start" name="refresh-outline" aria-hidden="true" />
          Restablecer estilo One UI
        </ion-button>
      </div>
    </div>
  `,
  styles: `
    .oui-cfg {
      display: grid;
      gap: 18px;
      padding: 20px;
      border-radius: var(--oui-r);
      border: 1px solid var(--nu-borde-suave);
      background: var(--nu-surface);
      box-shadow: var(--nu-elevacion-panel);
    }
    .bloque {
      display: grid;
      gap: 10px;
    }
    .etiqueta,
    .etiqueta-slider {
      margin: 0;
      font-size: 0.8125rem;
      line-height: 1.4;
      color: var(--nu-text-muted);
      font-weight: var(--nu-font-semibold);
    }
    .etiqueta-slider {
      position: absolute;
      top: 0;
      left: 0;
    }
    .seg {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 2px;
      padding: 4px;
      border-radius: 999px;
      background: var(--nu-bg);
      border: 1px solid var(--nu-borde-suave);
    }
    .seg button {
      min-height: 40px;
      padding: 0 14px;
      border: 0;
      border-radius: 999px;
      background: transparent;
      color: var(--nu-text);
      font: inherit;
      cursor: pointer;
      transition:
        background var(--oui-t2) var(--oui-emph),
        color var(--oui-t2) var(--oui-emph);
    }
    .seg button[aria-pressed='true'] {
      background: var(--nu-primary);
      color: var(--nu-on-primary);
      font-weight: var(--nu-font-semibold);
    }
    .swatches {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .swatches button {
      width: 44px;
      height: 44px;
      border-radius: 50%;
      background: hsl(var(--h) 90% 52%);
      border: 3px solid var(--nu-surface);
      box-shadow: 0 0 0 1.5px var(--nu-text-muted);
      cursor: pointer;
      transition: transform var(--oui-t2) var(--oui-spring);
    }
    .swatches button:hover {
      transform: scale(1.08);
    }
    .swatches button[aria-pressed='true'] {
      box-shadow: 0 0 0 3px var(--nu-text);
    }
    .slider-simple {
      padding-top: 26px;
    }
    .lista-movimiento {
      border-radius: var(--oui-rc);
      border: 1px solid var(--nu-borde-suave);
    }
    .pie {
      display: flex;
      justify-content: flex-end;
    }
  `,
})
export class OneUiPersonalizacionComponent {
  readonly tema = inject(TemaService);
  readonly matices = MATICES_ONE_UI;
  readonly temas: { valor: PreferenciaTema; etiqueta: string }[] = [
    { valor: 'sistema', etiqueta: 'Auto' },
    { valor: 'claro', etiqueta: 'Claro' },
    { valor: 'oscuro', etiqueta: 'Oscuro' },
    { valor: 'amoled', etiqueta: 'AMOLED' },
  ];
  readonly fondos: { valor: FondoModulo; etiqueta: string }[] = [
    { valor: 'punteado', etiqueta: 'Punteado' },
    { valor: 'glass', etiqueta: 'Glass' },
  ];

  readonly porcentajeMatiz = computed(() => `${(this.tema.personalizacion().matiz / 360) * 100}%`);
  readonly porcentajeRadio = computed(
    () => `${((this.tema.personalizacion().radio - 12) / (40 - 12)) * 100}%`,
  );
  readonly porcentajeEscala = computed(
    () => `${((this.tema.personalizacion().escalaTexto - 90) / (130 - 90)) * 100}%`,
  );
  readonly porcentajeBlur = computed(() => `${(this.tema.personalizacion().blur / 48) * 100}%`);
  readonly porcentajeTransparencia = computed(
    () => `${((this.tema.personalizacion().transparencia - 20) / (100 - 20)) * 100}%`,
  );

  alCambiarMatiz(evento: Event): void {
    const val = Number((evento.target as HTMLInputElement).value);
    this.tema.cambiarMatiz(val);
  }

  alCambiarRadio(evento: Event): void {
    const radio = Number((evento.target as HTMLInputElement).value);
    this.tema.actualizarPersonalizacion({ radio });
  }

  alCambiarEscala(evento: Event): void {
    const escalaTexto = Number((evento.target as HTMLInputElement).value);
    this.tema.actualizarPersonalizacion({ escalaTexto });
  }

  alCambiarBlur(evento: Event): void {
    const blur = Number((evento.target as HTMLInputElement).value);
    this.tema.actualizarPersonalizacion({ blur });
  }

  alCambiarTransparencia(evento: Event): void {
    const transparencia = Number((evento.target as HTMLInputElement).value);
    this.tema.actualizarPersonalizacion({ transparencia });
  }
}
