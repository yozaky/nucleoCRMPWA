import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonContent, IonIcon, IonItem, IonList, IonRadio, IonRadioGroup } from '@ionic/angular';
import { PreferenciasService } from '../../core/preferencias.service.js';
import { TemaService } from '../../core/tema.service.js';
import { OneUiPersonalizacionComponent } from '../../shared/oneui-personalizacion.component.js';
import { MotionEntradaDirective } from '../../shared/motion-ui.js';

@Component({
  selector: 'nu-tema-ajustes',
  standalone: true,
  imports: [
    RouterLink,
    IonContent,
    IonIcon,
    IonItem,
    IonList,
    IonRadio,
    IonRadioGroup,
    OneUiPersonalizacionComponent,
    MotionEntradaDirective,
  ],
  template: `
    <ion-content>
      <main class="tema-ajustes">
        <a class="volver" routerLink="/ajustes">
          <ion-icon name="chevron-back-outline" aria-hidden="true" />
          <span>Volver a Ajustes</span>
        </a>
        <header class="cabecera" nuMotionEntrada>
          <span class="icono-modulo" aria-hidden="true">
            <ion-icon name="color-palette-outline" />
          </span>
          <div>
            <h1>Tema y apariencia</h1>
            <p class="ayuda">
              Personaliza colores, redondeo, transparencia del vidrio, texto y animaciones.
            </p>
          </div>
        </header>

        <section class="bloque" aria-labelledby="personalizacion-titulo" nuMotionEntrada>
          <h2 id="personalizacion-titulo">Interfaz One UI</h2>
          <nu-oneui-personalizacion />
        </section>

        <section class="bloque" aria-labelledby="texto-modulo-titulo" nuMotionEntrada>
          <h2 id="texto-modulo-titulo">Tamaño de texto base</h2>
          <ion-radio-group
            aria-labelledby="texto-modulo-titulo"
            [value]="preferencias.texto()"
            (ionChange)="preferencias.cambiarTexto($event.detail.value)"
          >
            <ion-list lines="full" class="lista-texto">
              <ion-item>
                <ion-radio value="normal" justify="space-between">Normal (16 px)</ion-radio>
              </ion-item>
              <ion-item>
                <ion-radio value="grande" justify="space-between">Grande (+15 %)</ion-radio>
              </ion-item>
            </ion-list>
          </ion-radio-group>
          @if (tema.aviso()) {
            <p class="aviso" role="status">{{ tema.aviso() }}</p>
          }
        </section>
      </main>
    </ion-content>
  `,
  styles: `
    .tema-ajustes {
      max-width: 56rem;
      margin-inline: auto;
      padding: 16px 24px 32px;
      display: grid;
      gap: 20px;
    }
    .volver {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      min-height: 44px;
      color: var(--nu-primary);
      font-size: var(--nu-font-14);
      font-weight: var(--nu-font-semibold);
      text-decoration: none;
      justify-self: start;
    }
    .volver:hover {
      text-decoration: underline;
      text-underline-offset: 4px;
    }
    .cabecera {
      display: flex;
      align-items: center;
      gap: 16px;
      padding: 20px 24px;
      border-radius: var(--oui-r);
      border: 1px solid var(--nu-borde-suave);
      background: var(--nu-surface);
      box-shadow: var(--nu-elevacion-panel);
    }
    .icono-modulo {
      display: inline-grid;
      place-items: center;
      inline-size: 48px;
      block-size: 48px;
      border-radius: 16px;
      background: var(--nu-primary-soft);
      color: var(--nu-primary);
      flex-shrink: 0;
    }
    .icono-modulo ion-icon {
      inline-size: 24px;
      block-size: 24px;
    }
    h1 {
      margin: 0 0 4px;
      font-size: var(--nu-font-30);
    }
    h2 {
      margin: 0 0 12px;
      font-size: var(--nu-font-18);
    }
    .ayuda {
      margin: 0;
      color: var(--nu-text-muted);
      font-size: var(--nu-font-14);
    }
    .bloque {
      padding: 20px 24px;
      border-radius: var(--oui-r);
      border: 1px solid var(--nu-borde-suave);
      background: var(--nu-surface);
      box-shadow: var(--nu-elevacion-panel);
    }
    .lista-texto {
      border-radius: var(--oui-rc);
      border: 1px solid var(--nu-borde-suave);
    }
    .aviso {
      margin: 12px 0 0;
      font-size: var(--nu-font-14);
      color: var(--nu-warning);
    }
  `,
})
export class TemaAjustesPage {
  readonly tema = inject(TemaService);
  readonly preferencias = inject(PreferenciasService);
}
