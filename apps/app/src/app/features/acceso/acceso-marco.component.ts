import { Component, inject, input } from '@angular/core';
import { IonContent, IonIcon } from '@ionic/angular';
import { TemaService } from '../../core/tema.service.js';

@Component({
  selector: 'nu-acceso-marco',
  standalone: true,
  imports: [IonContent, IonIcon],
  template: `
    <ion-content [fullscreen]="true">
      <div class="pantalla-acceso">
        <!-- Columna izquierda: Identidad comercial y propuesta de valor (Desktop) -->
        <aside class="columna-identidad" aria-label="Identidad y propuesta comercial de Núcleo">
          <header class="identidad-cabecera">
            <div class="marca-contenedor">
              <div class="marca-monograma">
                <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">
                  <path d="M5 27V5h5l12 15V5h5v22h-5L10 12v15Z" fill="currentColor" />
                </svg>
              </div>
              <div class="marca-titular">
                <span class="marca-nombre">Núcleo</span>
                <span class="marca-etiqueta">Control comercial</span>
              </div>
            </div>
          </header>

          <div class="identidad-cuerpo">
            <h2 class="lema-titular">Todo tu negocio en un solo lugar.</h2>
            <p class="lema-parrafo">
              La plataforma que reemplaza la libreta, el chat y las hojas de cálculo para micro y
              pequeñas empresas.
            </p>

            <ul class="pilares-lista" role="list">
              <li class="pilar-item">
                <div class="pilar-icono">
                  <ion-icon name="people-outline" aria-hidden="true" />
                </div>
                <div class="pilar-contenido">
                  <strong>Clientes y prospectos</strong>
                  <span>Historial unificado, seguimiento comercial y saldos siempre al día.</span>
                </div>
              </li>
              <li class="pilar-item">
                <div class="pilar-icono">
                  <ion-icon name="receipt-outline" aria-hidden="true" />
                </div>
                <div class="pilar-contenido">
                  <strong>Cotizaciones y ventas</strong>
                  <span>Convierte cotizaciones a pedidos y notas de entrega sin recapturar.</span>
                </div>
              </li>
              <li class="pilar-item">
                <div class="pilar-icono">
                  <ion-icon name="wallet-outline" aria-hidden="true" />
                </div>
                <div class="pilar-contenido">
                  <strong>Cobranza organizada</strong>
                  <span>Saldos claros, control de vencimientos y recordatorios por WhatsApp.</span>
                </div>
              </li>
              <li class="pilar-item">
                <div class="pilar-icono">
                  <ion-icon name="cloud-offline-outline" aria-hidden="true" />
                </div>
                <div class="pilar-contenido">
                  <strong>Operación sin internet</strong>
                  <span>
                    Sigue vendiendo y cobrando en ruta o mostrador; se sincroniza al volver la red.
                  </span>
                </div>
              </li>
            </ul>
          </div>

          <footer class="identidad-pie">
            <div class="insignia-mexico">
              <span class="insignia-punto" aria-hidden="true"></span>
              <span>Hecho para micro y pequeñas empresas de México</span>
            </div>
          </footer>
        </aside>

        <!-- Columna derecha: Formulario de acceso centrado -->
        <section class="columna-formulario" aria-label="Acceso a la plataforma">
          <div class="barra-superior-formulario">
            <button
              type="button"
              class="boton-alternar-tema"
              (click)="tema.alternar()"
              [attr.aria-label]="tema.esOscuro() ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'"
              [title]="tema.esOscuro() ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'"
            >
              <ion-icon
                [name]="tema.esOscuro() ? 'sunny-outline' : 'moon-outline'"
                aria-hidden="true"
              />
              <span class="etiqueta-tema">{{
                tema.esOscuro() ? 'Modo claro' : 'Modo oscuro'
              }}</span>
            </button>
          </div>

          <div class="tarjeta-formulario">
            <header class="formulario-cabecera">
              <div class="marca-movil">
                <div class="marca-monograma movil">
                  <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">
                    <path d="M5 27V5h5l12 15V5h5v22h-5L10 12v15Z" fill="currentColor" />
                  </svg>
                </div>
                <span class="marca-nombre">Núcleo</span>
              </div>
              <h1>{{ titulo() }}</h1>
              <p class="detalle">{{ descripcion() }}</p>
            </header>

            <div class="formulario-cuerpo">
              <ng-content />
            </div>
          </div>
        </section>
      </div>
    </ion-content>
  `,
  styles: `
    :host {
      display: contents;
    }

    .pantalla-acceso {
      display: flex;
      min-block-size: 100%;
      box-sizing: border-box;
      background-color: var(--nu-bg);
      color: var(--nu-text);
    }

    /* Columna izquierda: Identidad visual en pantalla completa (Desktop >= 992px) */
    .columna-identidad {
      display: none;
    }

    @media (min-width: 992px) {
      .columna-identidad {
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        inline-size: 44%;
        min-inline-size: 24rem;
        max-inline-size: 34rem;
        padding: var(--nu-space-48) var(--nu-space-40);
        background-color: var(--nu-surface-2);
        border-inline-end: 1px solid var(--nu-border);
        box-sizing: border-box;
        overflow-y: auto;
      }
    }

    .identidad-cabecera {
      margin-block-end: var(--nu-space-32);
    }

    .marca-contenedor {
      display: flex;
      align-items: center;
      gap: var(--nu-space-12);
    }

    .marca-monograma {
      display: flex;
      align-items: center;
      justify-content: center;
      inline-size: 40px;
      block-size: 40px;
      border-radius: var(--nu-radius-control, 8px);
      background-color: var(--nu-primary);
      color: var(--nu-on-primary);
      flex-shrink: 0;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.12);
    }

    .marca-monograma.movil {
      inline-size: 32px;
      block-size: 32px;
      border-radius: 6px;
    }

    .marca-monograma svg {
      inline-size: 24px;
      block-size: 24px;
    }

    .marca-monograma.movil svg {
      inline-size: 18px;
      block-size: 18px;
    }

    .marca-titular {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .marca-nombre {
      font-size: var(--nu-font-20, 1.25rem);
      font-weight: 600;
      color: var(--nu-text);
      letter-spacing: -0.02em;
      line-height: 1.1;
    }

    .marca-etiqueta {
      font-size: var(--nu-font-12, 0.75rem);
      font-weight: 500;
      color: var(--nu-primary);
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }

    .identidad-cuerpo {
      display: flex;
      flex-direction: column;
      gap: var(--nu-space-24);
      margin-block: auto;
      padding-block: var(--nu-space-24);
    }

    .lema-titular {
      margin: 0;
      font-size: var(--nu-font-24, 1.5rem);
      font-weight: 600;
      color: var(--nu-text);
      line-height: 1.3;
      letter-spacing: -0.02em;
    }

    .lema-parrafo {
      margin: 0;
      font-size: var(--nu-font-14, 0.875rem);
      color: var(--nu-text-muted);
      line-height: 1.5;
    }

    .pilares-lista {
      display: flex;
      flex-direction: column;
      gap: var(--nu-space-16);
      list-style: none;
      padding: 0;
      margin: 0;
    }

    .pilar-item {
      display: flex;
      align-items: flex-start;
      gap: var(--nu-space-12);
      transition: transform 150ms ease-out;
    }

    @media (hover: hover) {
      .pilar-item:hover {
        transform: translateX(3px);
      }
    }

    .pilar-icono {
      display: flex;
      align-items: center;
      justify-content: center;
      inline-size: 36px;
      block-size: 36px;
      border-radius: var(--nu-radius-control, 8px);
      background-color: var(--nu-primary-soft);
      color: var(--nu-primary);
      flex-shrink: 0;
      font-size: 20px;
    }

    .pilar-contenido {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .pilar-contenido strong {
      font-size: var(--nu-font-14, 0.875rem);
      font-weight: 600;
      color: var(--nu-text);
      line-height: 1.3;
    }

    .pilar-contenido span {
      font-size: var(--nu-font-13, 0.8125rem);
      color: var(--nu-text-muted);
      line-height: 1.45;
    }

    .identidad-pie {
      margin-block-start: var(--nu-space-32);
      padding-block-start: var(--nu-space-16);
      border-block-start: 1px solid var(--nu-border);
    }

    .insignia-mexico {
      display: inline-flex;
      align-items: center;
      gap: var(--nu-space-8);
      font-size: var(--nu-font-12, 0.75rem);
      color: var(--nu-text-muted);
      font-weight: 500;
    }

    .insignia-punto {
      inline-size: 8px;
      block-size: 8px;
      border-radius: 50%;
      background-color: var(--nu-success);
      flex-shrink: 0;
    }

    /* Columna derecha: Formulario centrado */
    .columna-formulario {
      position: relative;
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: var(--nu-space-24) var(--nu-space-16);
      box-sizing: border-box;
      min-block-size: 100%;
    }

    @media (min-width: 600px) {
      .columna-formulario {
        padding: var(--nu-space-32);
      }
    }

    @media (min-width: 992px) {
      .columna-formulario {
        padding: var(--nu-space-48) var(--nu-space-32);
      }
    }

    .barra-superior-formulario {
      position: absolute;
      top: max(var(--nu-space-16), env(safe-area-inset-top));
      right: max(var(--nu-space-16), env(safe-area-inset-right));
      z-index: 10;
    }

    .boton-alternar-tema {
      display: inline-flex;
      align-items: center;
      gap: var(--nu-space-8);
      padding: var(--nu-space-6) var(--nu-space-12);
      background-color: var(--nu-surface);
      border: 1px solid var(--nu-border);
      border-radius: var(--nu-radius-control, 8px);
      color: var(--nu-text);
      cursor: pointer;
      font-size: var(--nu-font-13, 0.8125rem);
      font-weight: 500;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
      transition:
        background-color 150ms ease-out,
        border-color 150ms ease-out,
        color 150ms ease-out;
    }

    .boton-alternar-tema:hover {
      background-color: var(--nu-surface-2);
      border-color: var(--nu-text-muted);
    }

    .boton-alternar-tema:focus-visible {
      outline: 2px solid var(--nu-primary);
      outline-offset: 2px;
    }

    .boton-alternar-tema ion-icon {
      font-size: 18px;
      color: var(--nu-primary);
    }

    .tarjeta-formulario {
      inline-size: 100%;
      max-inline-size: 26rem;
      background-color: var(--nu-surface);
      border: 1px solid var(--nu-border);
      border-radius: 12px;
      padding: var(--nu-space-24);
      box-shadow: 0 4px 20px -2px rgba(0, 0, 0, 0.05);
      box-sizing: border-box;
      margin-block: auto;
    }

    @media (min-width: 600px) {
      .tarjeta-formulario {
        padding: var(--nu-space-32);
        box-shadow: 0 8px 30px -4px rgba(0, 0, 0, 0.08);
      }
    }

    :host-context(.ion-palette-dark) .tarjeta-formulario {
      box-shadow: 0 8px 30px -4px rgba(0, 0, 0, 0.5);
    }

    .formulario-cabecera {
      margin-block-end: var(--nu-space-24);
    }

    .marca-movil {
      display: inline-flex;
      align-items: center;
      gap: var(--nu-space-8);
      margin-block-end: var(--nu-space-16);
    }

    @media (min-width: 992px) {
      .marca-movil {
        display: none;
      }
    }

    h1 {
      margin: 0 0 var(--nu-space-8);
      font-size: var(--nu-font-24, 1.5rem);
      font-weight: 600;
      color: var(--nu-text);
      letter-spacing: -0.02em;
    }

    .detalle {
      margin: 0;
      font-size: var(--nu-font-14, 0.875rem);
      color: var(--nu-text-muted);
      line-height: 1.45;
    }

    .formulario-cuerpo {
      min-inline-size: 0;
    }
  `,
})
export class AccesoMarcoComponent {
  readonly tema = inject(TemaService);
  readonly titulo = input.required<string>();
  readonly descripcion = input.required<string>();
}
