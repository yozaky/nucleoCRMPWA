import { Component, inject, input } from '@angular/core';
import { IonContent, IonIcon } from '@ionic/angular';
import { TemaService } from '../../core/tema.service.js';

@Component({
  selector: 'nu-acceso-marco',
  standalone: true,
  imports: [IonContent, IonIcon],
  template: `
    <ion-content>
      <div class="pagina-acceso">
        <!-- Fondo de profundidad y textura para el efecto de cristal (glassmorphism) -->
        <div class="ambiente-fondo" aria-hidden="true">
          <div class="orbe orbe-primario"></div>
          <div class="orbe orbe-acento"></div>
          <div class="rejilla-sutil"></div>
        </div>

        <div class="contenedor-acceso">
          <!-- Panel de identidad visual (desktop) -->
          <aside class="panel-identidad" aria-label="Identidad y características de Núcleo">
            <div class="bloque-superior-identidad">
              <div class="marca-panel">
                <div class="monograma-marco">
                  <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">
                    <path d="M5 27V5h5l12 15V5h5v22h-5L10 12v15Z" fill="currentColor" />
                  </svg>
                </div>
                <div class="marca-info">
                  <span class="marca-nombre">Núcleo</span>
                  <span class="marca-etiqueta">Control comercial</span>
                </div>
              </div>

              <div class="propuesta-valor">
                <h2 class="lema-principal">El núcleo operativo y comercial de tu negocio.</h2>
                <p class="lema-descripcion">
                  Clientes, cotizaciones, notas de venta, cobranza e inventario sincronizados en una
                  sola plataforma hecha para el ritmo real de tu empresa.
                </p>
              </div>

              <ul class="lista-pilares" role="list">
                <li class="item-pilar">
                  <div class="icono-pilar">
                    <ion-icon name="people-outline" aria-hidden="true" />
                  </div>
                  <div class="texto-pilar">
                    <strong>Clientes y catálogo único</strong>
                    <span>Historial comercial y saldos por cliente siempre al día.</span>
                  </div>
                </li>
                <li class="item-pilar">
                  <div class="icono-pilar">
                    <ion-icon name="receipt-outline" aria-hidden="true" />
                  </div>
                  <div class="texto-pilar">
                    <strong>Ciclo de venta sin recaptura</strong>
                    <span>Convierte cotizaciones a pedidos y notas de venta al instante.</span>
                  </div>
                </li>
                <li class="item-pilar">
                  <div class="icono-pilar">
                    <ion-icon name="wallet-outline" aria-hidden="true" />
                  </div>
                  <div class="texto-pilar">
                    <strong>Cobranza clara y recordatorios</strong>
                    <span>Control de vencimientos y avisos directos por WhatsApp.</span>
                  </div>
                </li>
                <li class="item-pilar">
                  <div class="icono-pilar">
                    <ion-icon name="cloud-offline-outline" aria-hidden="true" />
                  </div>
                  <div class="texto-pilar">
                    <strong>Operación continua sin internet</strong>
                    <span>Continúa registrando aun sin red; se sincroniza al volver la señal.</span>
                  </div>
                </li>
              </ul>
            </div>

            <footer class="pie-identidad">
              <span class="insignia-confianza">
                Diseñado para micro y pequeñas empresas en México
              </span>
            </footer>
          </aside>

          <!-- Tarjeta del formulario de acceso -->
          <section class="tarjeta-acceso" aria-label="Formulario de acceso">
            <header class="cabecera">
              <div class="fila-superior">
                <div class="marca-movil">
                  <div class="monograma-marco movil">
                    <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">
                      <path d="M5 27V5h5l12 15V5h5v22h-5L10 12v15Z" fill="currentColor" />
                    </svg>
                  </div>
                  <span>Núcleo</span>
                </div>
                <div class="contexto-escritorio" aria-hidden="true">
                  <span class="etiqueta-sesion">Acceso seguro</span>
                </div>
                <button
                  type="button"
                  class="boton-tema"
                  (click)="tema.alternar()"
                  [attr.aria-label]="
                    tema.esOscuro() ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'
                  "
                  [title]="tema.esOscuro() ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'"
                >
                  <ion-icon
                    [name]="tema.esOscuro() ? 'sunny-outline' : 'moon-outline'"
                    aria-hidden="true"
                  />
                </button>
              </div>
              <h1>{{ titulo() }}</h1>
              <p class="detalle">{{ descripcion() }}</p>
            </header>
            <div class="formulario"><ng-content /></div>
          </section>
        </div>
      </div>
    </ion-content>
  `,
  styles: `
    :host {
      display: contents;
    }
    .pagina-acceso {
      position: relative;
      display: flex;
      min-block-size: 100%;
      align-items: center;
      justify-content: center;
      padding: var(--nu-space-16);
      padding-block-start: max(var(--nu-space-24), env(safe-area-inset-top));
      padding-block-end: max(var(--nu-space-24), env(safe-area-inset-bottom));
      box-sizing: border-box;
      overflow: hidden;
      background-color: var(--nu-bg);
    }
    @media (min-width: 992px) {
      .pagina-acceso {
        padding: var(--nu-space-32) var(--nu-space-24);
      }
    }

    /* Ambiente de fondo para darle textura viva y profundidad al glassmorphism */
    .ambiente-fondo {
      position: absolute;
      inset: 0;
      pointer-events: none;
      overflow: hidden;
      z-index: 0;
    }
    .orbe {
      position: absolute;
      border-radius: 50%;
      filter: blur(80px);
      transform: translate3d(0, 0, 0);
    }
    .orbe-primario {
      inline-size: 520px;
      block-size: 520px;
      top: -120px;
      right: -80px;
      background: radial-gradient(
        circle,
        color-mix(in srgb, var(--nu-primary) 22%, transparent) 0%,
        transparent 70%
      );
    }
    .orbe-acento {
      inline-size: 560px;
      block-size: 560px;
      bottom: -160px;
      left: -100px;
      background: radial-gradient(
        circle,
        color-mix(in srgb, var(--nu-accent) 15%, transparent) 0%,
        transparent 70%
      );
    }
    :host-context(.ion-palette-dark) .orbe-primario {
      background: radial-gradient(
        circle,
        color-mix(in srgb, var(--nu-primary) 28%, transparent) 0%,
        transparent 70%
      );
    }
    :host-context(.ion-palette-dark) .orbe-acento {
      background: radial-gradient(
        circle,
        color-mix(in srgb, var(--nu-accent) 22%, transparent) 0%,
        transparent 70%
      );
    }
    .rejilla-sutil {
      position: absolute;
      inset: 0;
      background-image:
        linear-gradient(
          to right,
          color-mix(in srgb, var(--nu-border) 35%, transparent) 1px,
          transparent 1px
        ),
        linear-gradient(
          to bottom,
          color-mix(in srgb, var(--nu-border) 35%, transparent) 1px,
          transparent 1px
        );
      background-size: 36px 36px;
      mask-image: radial-gradient(circle at center, black 40%, transparent 85%);
      -webkit-mask-image: radial-gradient(circle at center, black 40%, transparent 85%);
      opacity: 0.45;
    }

    .contenedor-acceso {
      position: relative;
      z-index: 1;
      inline-size: 100%;
      max-inline-size: 28rem;
      display: flex;
      flex-direction: column;
      box-sizing: border-box;
      gap: var(--nu-space-24);
    }
    @media (min-width: 992px) {
      .contenedor-acceso {
        max-inline-size: 64rem;
        display: grid;
        grid-template-columns: 1.15fr 1fr;
        gap: var(--nu-space-32);
        align-items: stretch;
      }
    }

    /* Panel de identidad para pantallas de escritorio */
    .panel-identidad {
      display: none;
    }
    @media (min-width: 992px) {
      .panel-identidad {
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        background: color-mix(in srgb, var(--nu-surface) 72%, transparent);
        backdrop-filter: blur(24px);
        -webkit-backdrop-filter: blur(24px);
        border: 1px solid color-mix(in srgb, var(--nu-border) 80%, transparent);
        border-radius: 16px;
        padding: var(--nu-space-36) var(--nu-space-32);
        box-shadow:
          0 20px 48px -12px rgba(0, 0, 0, 0.08),
          inset 0 1px 1px 0 rgba(255, 255, 255, 0.45);
        box-sizing: border-box;
      }
    }
    :host-context(.ion-palette-dark) .panel-identidad {
      background: color-mix(in srgb, var(--nu-surface) 65%, transparent);
      border-color: color-mix(in srgb, var(--nu-border) 75%, rgba(255, 255, 255, 0.12));
      box-shadow:
        0 24px 54px -14px rgba(0, 0, 0, 0.6),
        inset 0 1px 1px 0 rgba(255, 255, 255, 0.1);
    }

    @media (prefers-reduced-motion: no-preference) {
      .panel-identidad {
        animation: entradaDeslizada 320ms cubic-bezier(0.16, 1, 0.3, 1) backwards;
      }
      .tarjeta-acceso {
        animation: entradaDeslizada 380ms cubic-bezier(0.16, 1, 0.3, 1) backwards;
      }
    }

    @keyframes entradaDeslizada {
      from {
        opacity: 0;
        transform: translateY(16px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    .bloque-superior-identidad {
      display: flex;
      flex-direction: column;
    }
    .marca-panel {
      display: flex;
      align-items: center;
      gap: var(--nu-space-12);
      margin-block-end: var(--nu-space-24);
    }
    .monograma-marco {
      display: flex;
      align-items: center;
      justify-content: center;
      inline-size: 44px;
      block-size: 44px;
      border-radius: 10px;
      background: color-mix(in srgb, var(--nu-primary-soft) 80%, transparent);
      border: 1px solid color-mix(in srgb, var(--nu-primary) 30%, transparent);
      box-shadow: inset 0 1px 1px 0 rgba(255, 255, 255, 0.3);
      flex-shrink: 0;
      transition: transform 180ms ease-out;
    }
    .monograma-marco.movil {
      inline-size: 36px;
      block-size: 36px;
      border-radius: 8px;
    }
    .monograma-marco svg {
      inline-size: 26px;
      block-size: 26px;
      color: var(--nu-primary);
    }
    .monograma-marco.movil svg {
      inline-size: 22px;
      block-size: 22px;
    }
    .marca-info {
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
      letter-spacing: 0.06em;
    }
    .propuesta-valor {
      margin-block-end: var(--nu-space-24);
    }
    .lema-principal {
      margin: 0 0 var(--nu-space-8);
      font-size: var(--nu-font-20, 1.25rem);
      font-weight: 600;
      color: var(--nu-text);
      line-height: 1.35;
      letter-spacing: -0.015em;
    }
    .lema-descripcion {
      margin: 0;
      font-size: var(--nu-font-14, 0.875rem);
      color: var(--nu-text-muted);
      line-height: 1.5;
    }
    .lista-pilares {
      display: flex;
      flex-direction: column;
      gap: var(--nu-space-12);
      list-style: none;
      padding: 0;
      margin: 0;
    }
    .item-pilar {
      display: flex;
      align-items: flex-start;
      gap: var(--nu-space-12);
      padding: var(--nu-space-8) var(--nu-space-12);
      border-radius: var(--nu-radius-control, 8px);
      border: 1px solid transparent;
      transition:
        transform 180ms ease-out,
        background-color 180ms ease-out,
        border-color 180ms ease-out;
    }
    @media (hover: hover) {
      .item-pilar:hover {
        background: color-mix(in srgb, var(--nu-surface) 60%, transparent);
        border-color: color-mix(in srgb, var(--nu-border) 70%, transparent);
        transform: translateX(4px);
      }
    }
    .icono-pilar {
      display: flex;
      align-items: center;
      justify-content: center;
      inline-size: 34px;
      block-size: 34px;
      border-radius: var(--nu-radius-control, 6px);
      background: var(--nu-primary-soft);
      border: 1px solid color-mix(in srgb, var(--nu-primary) 20%, transparent);
      color: var(--nu-primary);
      flex-shrink: 0;
      font-size: 18px;
      transition:
        background-color 180ms ease-out,
        color 180ms ease-out;
    }
    .texto-pilar {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .texto-pilar strong {
      font-size: var(--nu-font-14, 0.875rem);
      font-weight: 600;
      color: var(--nu-text);
      line-height: 1.3;
    }
    .texto-pilar span {
      font-size: var(--nu-font-12, 0.75rem);
      color: var(--nu-text-muted);
      line-height: 1.4;
    }
    .pie-identidad {
      margin-block-start: var(--nu-space-24);
      padding-block-start: var(--nu-space-16);
      border-block-start: 1px solid var(--nu-border);
    }
    .insignia-confianza {
      display: inline-block;
      font-size: var(--nu-font-12, 0.75rem);
      color: var(--nu-text-muted);
      font-weight: 500;
    }

    /* Tarjeta del formulario */
    .tarjeta-acceso {
      inline-size: 100%;
      background: color-mix(in srgb, var(--nu-surface) 92%, transparent);
      backdrop-filter: blur(24px);
      -webkit-backdrop-filter: blur(24px);
      border: 1px solid color-mix(in srgb, var(--nu-border) 85%, transparent);
      border-radius: 16px;
      padding: var(--nu-space-24);
      box-shadow:
        0 20px 48px -12px rgba(0, 0, 0, 0.08),
        inset 0 1px 1px 0 rgba(255, 255, 255, 0.5);
      box-sizing: border-box;
      transition:
        background-color 180ms ease-out,
        border-color 180ms ease-out,
        box-shadow 180ms ease-out;
    }
    @media (min-width: 600px) {
      .tarjeta-acceso {
        padding: var(--nu-space-32);
        box-shadow:
          0 24px 52px -12px rgba(0, 0, 0, 0.1),
          inset 0 1px 1px 0 rgba(255, 255, 255, 0.5);
      }
    }
    @media (min-width: 992px) {
      .tarjeta-acceso {
        display: flex;
        flex-direction: column;
        justify-content: center;
        padding: var(--nu-space-40) var(--nu-space-32);
      }
    }
    :host-context(.ion-palette-dark) .tarjeta-acceso {
      background: color-mix(in srgb, var(--nu-surface) 86%, transparent);
      border-color: color-mix(in srgb, var(--nu-border) 80%, rgba(255, 255, 255, 0.12));
      box-shadow:
        0 24px 54px -14px rgba(0, 0, 0, 0.6),
        inset 0 1px 1px 0 rgba(255, 255, 255, 0.1);
    }
    .cabecera {
      margin-block-end: var(--nu-space-24);
      overflow-wrap: anywhere;
    }
    .fila-superior {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--nu-space-16);
      margin-block-end: var(--nu-space-20);
    }
    .marca-movil {
      display: inline-flex;
      align-items: center;
      gap: var(--nu-space-10);
      margin: 0;
      font-size: var(--nu-font-18, 1.125rem);
      font-weight: 600;
      color: var(--nu-text);
      letter-spacing: -0.01em;
    }
    @media (min-width: 992px) {
      .marca-movil {
        display: none;
      }
    }
    .contexto-escritorio {
      display: none;
    }
    @media (min-width: 992px) {
      .contexto-escritorio {
        display: inline-flex;
        align-items: center;
      }
    }
    .etiqueta-sesion {
      font-size: var(--nu-font-12, 0.75rem);
      font-weight: 500;
      color: var(--nu-text-muted);
      letter-spacing: 0.04em;
      text-transform: uppercase;
      background: color-mix(in srgb, var(--nu-surface-2) 80%, transparent);
      border: 1px solid var(--nu-border);
      border-radius: var(--nu-radius-control, 6px);
      padding: 4px 10px;
    }
    .boton-tema {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      inline-size: 40px;
      block-size: 40px;
      padding: 0;
      background: color-mix(in srgb, var(--nu-surface-2) 85%, transparent);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border: 1px solid var(--nu-border);
      border-radius: var(--nu-radius-control, 8px);
      color: var(--nu-text);
      cursor: pointer;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
      transition:
        transform 150ms ease-out,
        background-color 150ms ease-out,
        border-color 150ms ease-out,
        color 150ms ease-out;
    }
    .boton-tema:hover {
      background: var(--nu-primary-soft);
      border-color: var(--nu-primary);
      color: var(--nu-primary);
      transform: translateY(-1px);
    }
    .boton-tema:active {
      transform: translateY(0);
    }
    .boton-tema:focus-visible {
      outline: 2px solid var(--nu-primary);
      outline-offset: 2px;
    }
    .boton-tema ion-icon {
      font-size: 20px;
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
    .formulario {
      min-inline-size: 0;
    }
  `,
})
export class AccesoMarcoComponent {
  readonly tema = inject(TemaService);
  readonly titulo = input.required<string>();
  readonly descripcion = input.required<string>();
}
