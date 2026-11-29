import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonButton,
  IonContent,
  IonIcon,
  IonItem,
  IonList,
  IonRadio,
  IonRadioGroup,
} from '@ionic/angular';
import { PreferenciasService } from '../../core/preferencias.service.js';
import { TemaService } from '../../core/tema.service.js';
import { OneUiPersonalizacionComponent } from '../../shared/oneui-personalizacion.component.js';
import { MotionEntradaDirective } from '../../shared/motion-ui.js';

@Component({
  selector: 'nu-tema-ajustes',
  standalone: true,
  imports: [
    RouterLink,
    IonButton,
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
              Personaliza colores, fondo de módulos, redondeo, blur, texto y animaciones.
            </p>
          </div>
        </header>

        <div class="rejilla-tema">
          <section class="columna-controles" aria-label="Opciones de interfaz One UI">
            <nu-oneui-personalizacion />
          </section>

          <aside class="columna-lateral">
            <section class="bloque vista-previa" aria-labelledby="vista-previa-titulo">
              <div class="cabecera-previa">
                <h2 id="vista-previa-titulo">Vista previa en vivo</h2>
                <span class="chip-previa">
                  {{ tema.personalizacion().fondo === 'glass' ? 'Glass' : 'Punteado' }}
                </span>
              </div>
              <div class="tarjeta-demo oui-glass">
                <div class="demo-fila">
                  <div>
                    <strong class="demo-titulo">Nota de venta NV-1042</strong>
                    <p class="demo-sub">Ejemplo en vivo de bordes, colores y contraste.</p>
                  </div>
                  <span class="demo-monto numero">$1,480.00</span>
                </div>
                <div class="demo-barra">
                  <div class="demo-progreso"></div>
                </div>
                <div class="demo-acciones">
                  <ion-button size="small">Acción principal</ion-button>
                  <ion-button size="small" fill="outline">Secundaria</ion-button>
                </div>
              </div>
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
          </aside>
        </div>
      </main>
    </ion-content>
  `,
  styles: `
    :host {
      display: block;
    }
    .tema-ajustes {
      max-width: 1120px;
      margin-inline: auto;
      padding: 16px 16px 84px;
      display: grid;
      gap: 16px;
      width: 100%;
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
      padding: 20px 22px;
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
      font-size: var(--nu-font-24);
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
    .rejilla-tema {
      display: grid;
      gap: 16px;
      align-items: start;
      min-width: 0;
    }
    .columna-controles,
    .columna-lateral {
      display: grid;
      gap: 16px;
      min-width: 0;
    }
    .bloque {
      padding: 20px;
      border-radius: var(--oui-r);
      border: 1px solid var(--nu-borde-suave);
      background: var(--nu-surface);
      box-shadow: var(--nu-elevacion-panel);
      min-width: 0;
    }
    .cabecera-previa {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-block-end: 12px;
    }
    .cabecera-previa h2 {
      margin: 0;
    }
    .chip-previa {
      padding: 3px 10px;
      border-radius: 999px;
      background: var(--nu-primary-soft);
      color: var(--nu-primary);
      font-size: var(--nu-font-12);
      font-weight: var(--nu-font-semibold);
    }
    .tarjeta-demo {
      display: grid;
      gap: 12px;
      padding: 16px;
      border-radius: var(--oui-rc);
    }
    .demo-fila {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .demo-titulo {
      display: block;
      font-size: var(--nu-font-16);
      font-weight: var(--nu-font-semibold);
    }
    .demo-sub {
      margin: 2px 0 0;
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
    }
    .demo-monto {
      font-size: var(--nu-font-18);
      font-weight: var(--nu-font-semibold);
      color: var(--nu-primary);
      font-variant-numeric: tabular-nums;
    }
    .demo-barra {
      height: 8px;
      border-radius: 999px;
      background: var(--nu-surface-2);
      overflow: hidden;
    }
    .demo-progreso {
      width: 68%;
      height: 100%;
      border-radius: 999px;
      background: var(--nu-primary);
    }
    .demo-acciones {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .lista-texto {
      border-radius: var(--oui-rc);
      border: 1px solid var(--nu-borde-suave);
      overflow: hidden;
    }
    .aviso {
      margin: 12px 0 0;
      font-size: var(--nu-font-14);
      color: var(--nu-warning);
    }
    @media (min-width: 960px) {
      .tema-ajustes {
        padding: 20px 24px 48px;
      }
      .rejilla-tema {
        grid-template-columns: minmax(0, 1.35fr) minmax(18rem, 0.95fr);
        gap: 20px;
      }
      h1 {
        font-size: var(--nu-font-30);
      }
    }
  `,
})
export class TemaAjustesPage {
  readonly tema = inject(TemaService);
  readonly preferencias = inject(PreferenciasService);
}
