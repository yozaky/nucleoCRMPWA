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
        <div class="seg seg-tema" role="group" aria-label="Tema One UI">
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
        <div class="seg seg-fondo" role="group" aria-label="Fondo de los módulos">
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
        <div class="oui-sl" [style.--v]="porcentajeMatiz()">
          <div class="oui-sl-cab">
            <label for="sl-matiz" class="etiqueta-slider">Matiz personalizado</label>
            <output aria-live="polite">{{ tema.personalizacion().matiz }}°</output>
          </div>
          <input
            id="sl-matiz"
            type="range"
            min="0"
            max="360"
            [value]="tema.personalizacion().matiz"
            aria-label="Matiz"
            (input)="alCambiarMatiz($event)"
          />
        </div>
      </div>

      <div class="oui-sl" [style.--v]="porcentajeRadio()">
        <div class="oui-sl-cab">
          <label for="sl-radio" class="etiqueta-slider">Radio de esquinas</label>
          <output aria-live="polite">{{ tema.personalizacion().radio }} px</output>
        </div>
        <input
          id="sl-radio"
          type="range"
          min="12"
          max="40"
          [value]="tema.personalizacion().radio"
          aria-label="Radio de esquinas"
          (input)="alCambiarRadio($event)"
        />
      </div>

      <div class="oui-sl" [style.--v]="porcentajeEscala()">
        <div class="oui-sl-cab">
          <label for="sl-escala" class="etiqueta-slider">Escala de texto</label>
          <output aria-live="polite">{{ tema.personalizacion().escalaTexto }} %</output>
        </div>
        <input
          id="sl-escala"
          type="range"
          min="90"
          max="130"
          [value]="tema.personalizacion().escalaTexto"
          aria-label="Escala de texto"
          (input)="alCambiarEscala($event)"
        />
      </div>

      <div class="oui-sl" [style.--v]="porcentajeBlur()">
        <div class="oui-sl-cab">
          <label for="sl-blur" class="etiqueta-slider">Intensidad del blur</label>
          <output aria-live="polite">{{ tema.personalizacion().blur }} px</output>
        </div>
        <input
          id="sl-blur"
          type="range"
          min="0"
          max="48"
          [value]="tema.personalizacion().blur"
          aria-label="Intensidad del blur"
          (input)="alCambiarBlur($event)"
        />
      </div>

      <div class="oui-sl" [style.--v]="porcentajeTransparencia()">
        <div class="oui-sl-cab">
          <label for="sl-transp" class="etiqueta-slider">Transparencia del vidrio</label>
          <output aria-live="polite">{{ tema.personalizacion().transparencia }} %</output>
        </div>
        <input
          id="sl-transp"
          type="range"
          min="20"
          max="100"
          [value]="tema.personalizacion().transparencia"
          aria-label="Transparencia del vidrio"
          (input)="alCambiarTransparencia($event)"
        />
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
    :host {
      display: block;
      min-width: 0;
    }
    .oui-cfg {
      display: grid;
      gap: 18px;
      padding: 20px;
      border-radius: var(--oui-r);
      border: 1px solid var(--nu-borde-suave);
      background: var(--nu-surface);
      box-shadow: var(--nu-elevacion-panel);
      min-width: 0;
    }
    .bloque {
      display: grid;
      gap: 10px;
      min-width: 0;
    }
    .etiqueta,
    .etiqueta-slider {
      margin: 0;
      font-size: 0.8125rem;
      line-height: 1.4;
      color: var(--nu-text-muted);
      font-weight: var(--nu-font-semibold);
    }
    .oui-sl-cab {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .seg {
      display: grid;
      gap: 4px;
      padding: 4px;
      border-radius: var(--oui-rc);
      background: var(--nu-bg);
      border: 1px solid var(--nu-borde-suave);
      width: 100%;
    }
    .seg-tema {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
    .seg-fondo {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    @media (max-width: 479px) {
      .seg-tema {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    .seg button {
      min-height: 42px;
      padding: 0 10px;
      border: 0;
      border-radius: 999px;
      background: transparent;
      color: var(--nu-text);
      font: inherit;
      font-size: var(--nu-font-14);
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
      gap: 10px;
    }
    .swatches button {
      width: 40px;
      height: 40px;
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
    .lista-movimiento {
      border-radius: var(--oui-rc);
      border: 1px solid var(--nu-borde-suave);
      overflow: hidden;
    }
    .pie {
      display: flex;
      justify-content: flex-end;
      flex-wrap: wrap;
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
