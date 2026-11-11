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
        <!-- Columna izquierda: Showcase comercial con demostración visual viva (Desktop) -->
        <aside class="columna-identidad" aria-label="Identidad y propuesta comercial de Núcleo">
          <div class="identidad-contenido">
            <header class="identidad-cabecera">
              <div class="marca-contenedor">
                <div class="marca-monograma">
                  <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">
                    <path d="M5 27V5h5l12 15V5h5v22h-5L10 12v15Z" fill="currentColor" />
                  </svg>
                </div>
                <div class="marca-titular">
                  <span class="marca-nombre">Núcleo</span>
                  <span class="marca-etiqueta">Sistema operativo comercial</span>
                </div>
              </div>
            </header>

            <div class="identidad-cuerpo">
              <h2 class="lema-titular">Todo el control de tu empresa en un solo lugar.</h2>
              <p class="lema-parrafo">
                La plataforma que reemplaza la libreta, el chat y las hojas de cálculo para micro y
                pequeñas empresas.
              </p>

              <!-- Tarjeta de demostración viva del producto (Glassy) -->
              <div class="tarjeta-demostracion" aria-hidden="true">
                <div class="demo-cabecera">
                  <div class="demo-info">
                    <span class="demo-cliente">Distribuidora La Central</span>
                    <span class="demo-folio">Nota de venta #NV-1048</span>
                  </div>
                  <span class="demo-estado-pagada">Cobrada</span>
                </div>
                <div class="demo-cifras">
                  <span class="demo-importe">$4,850.00 <small>MXN</small></span>
                  <span class="demo-saldo">Saldo: $0.00</span>
                </div>
                <div class="demo-chips">
                  <div class="demo-chip">
                    <ion-icon name="receipt-outline" />
                    <span>Inventario descontado</span>
                  </div>
                  <div class="demo-chip">
                    <ion-icon name="cloud-offline-outline" />
                    <span>Sincronizado sin conexión</span>
                  </div>
                </div>
              </div>

              <!-- Tres pilares clave -->
              <ul class="pilares-lista" role="list">
                <li class="pilar-item">
                  <div class="pilar-icono">
                    <ion-icon name="people-outline" aria-hidden="true" />
                  </div>
                  <div class="pilar-contenido">
                    <strong>Clientes y catálogo unificado</strong>
                    <span>Expediente único con historial comercial y saldos siempre al día.</span>
                  </div>
                </li>
                <li class="pilar-item">
                  <div class="pilar-icono">
                    <ion-icon name="receipt-outline" aria-hidden="true" />
                  </div>
                  <div class="pilar-contenido">
                    <strong>De cotización a venta directa</strong>
                    <span>Convierte cotizaciones a pedidos y notas de entrega sin recapturar.</span>
                  </div>
                </li>
                <li class="pilar-item">
                  <div class="pilar-icono">
                    <ion-icon name="wallet-outline" aria-hidden="true" />
                  </div>
                  <div class="pilar-contenido">
                    <strong>Cobranza organizada</strong>
                    <span>Control de vencimientos y recordatorios directos por WhatsApp.</span>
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
          </div>
        </aside>

        <!-- Columna derecha: Formulario centrado con efecto glassy y proporciones optimizadas -->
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

          <div class="envoltorio-formulario">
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

                <div class="insignia-seguridad" aria-hidden="true">
                  <ion-icon name="shield-checkmark-outline" />
                  <span>Acceso seguro</span>
                </div>

                <h1>{{ titulo() }}</h1>
                <p class="detalle">{{ descripcion() }}</p>
              </header>

              <div class="formulario-cuerpo">
                <ng-content />
              </div>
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
      min-block-size: 100vh;
      box-sizing: border-box;
      background-color: var(--nu-bg);
      color: var(--nu-text);
    }

    /* Columna izquierda: Showcase comercial profundo (Desktop >= 992px) */
    .columna-identidad {
      display: none;
    }

    @media (min-width: 992px) {
      .columna-identidad {
        display: flex;
        flex-direction: column;
        inline-size: 44%;
        min-inline-size: 24rem;
        max-inline-size: 32rem;
        padding: var(--nu-space-24) var(--nu-space-32);
        background-color: var(--nu-hero-bg-start);
        background-image:
          radial-gradient(circle at 15% 15%, rgba(var(--nu-primary-rgb), 0.25) 0%, transparent 45%),
          linear-gradient(
            160deg,
            var(--nu-hero-bg-start) 0%,
            var(--nu-hero-bg-mid) 50%,
            var(--nu-hero-bg-end) 100%
          );
        color: var(--nu-hero-text);
        box-sizing: border-box;
        overflow-y: auto;
      }
    }

    :host-context(.ion-palette-dark) .columna-identidad {
      background-color: var(--nu-hero-bg-start);
      background-image:
        radial-gradient(circle at 15% 15%, rgba(var(--nu-primary-rgb), 0.18) 0%, transparent 45%),
        linear-gradient(
          160deg,
          var(--nu-hero-bg-start) 0%,
          var(--nu-hero-bg-mid) 50%,
          var(--nu-hero-bg-end) 100%
        );
      border-inline-end: 1px solid var(--nu-border);
    }

    .identidad-contenido {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      min-block-size: 100%;
      margin: 0 auto;
      inline-size: 100%;
      max-inline-size: 26rem;
      gap: var(--nu-space-16);
    }

    .identidad-cabecera {
      margin-block-end: var(--nu-space-8);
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
      inline-size: 38px;
      block-size: 38px;
      border-radius: var(--nu-radius-control, 6px);
      background-color: rgba(255, 255, 255, 0.15);
      border: 1px solid rgba(255, 255, 255, 0.25);
      color: var(--nu-hero-text);
      flex-shrink: 0;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
    }

    .marca-monograma.movil {
      inline-size: 32px;
      block-size: 32px;
      border-radius: var(--nu-radius-control, 6px);
      background-color: var(--nu-primary);
      color: var(--nu-on-primary);
      border: none;
      box-shadow: none;
    }

    .marca-monograma svg {
      inline-size: 22px;
      block-size: 22px;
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
      color: var(--nu-hero-text);
      letter-spacing: -0.02em;
      line-height: 1.1;
    }

    .marca-etiqueta {
      font-size: var(--nu-font-12, 0.75rem);
      font-weight: 500;
      color: var(--nu-hero-accent);
      text-transform: uppercase;
      letter-spacing: 0.06em;
    }

    .identidad-cuerpo {
      display: flex;
      flex-direction: column;
      gap: var(--nu-space-12);
      margin-block: auto;
    }

    .lema-titular {
      margin: 0;
      font-size: var(--nu-font-20, 1.25rem);
      font-weight: 600;
      color: var(--nu-hero-text);
      line-height: 1.3;
      letter-spacing: -0.02em;
    }

    .lema-parrafo {
      margin: 0;
      font-size: var(--nu-font-13, 0.8125rem);
      color: rgba(255, 255, 255, 0.82);
      line-height: 1.45;
    }

    /* Tarjeta viva de demostración comercial con efecto Glassmorphism */
    .tarjeta-demostracion {
      background: rgba(255, 255, 255, 0.08);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      border: 1px solid rgba(255, 255, 255, 0.18);
      border-radius: 10px;
      padding: var(--nu-space-12) var(--nu-space-16);
      display: flex;
      flex-direction: column;
      gap: var(--nu-space-8);
      box-shadow: 0 8px 24px -4px rgba(0, 0, 0, 0.25);
    }

    .demo-cabecera {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--nu-space-8);
    }

    .demo-info {
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .demo-cliente {
      font-size: var(--nu-font-13, 0.8125rem);
      font-weight: 600;
      color: var(--nu-hero-text);
    }

    .demo-folio {
      font-size: var(--nu-font-12, 0.75rem);
      color: rgba(255, 255, 255, 0.75);
    }

    .demo-estado-pagada {
      font-size: var(--nu-font-12, 0.75rem);
      font-weight: 600;
      color: var(--nu-hero-success);
      background: rgba(30, 123, 74, 0.3);
      border: 1px solid rgba(92, 201, 143, 0.4);
      border-radius: var(--nu-radius-control, 4px);
      padding: 1px 6px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .demo-cifras {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--nu-space-8);
      padding-block: var(--nu-space-4);
      border-block: 1px solid rgba(255, 255, 255, 0.12);
    }

    .demo-importe {
      font-size: var(--nu-font-18, 1.125rem);
      font-weight: 700;
      color: var(--nu-hero-text);
      font-variant-numeric: tabular-nums;
    }

    .demo-importe small {
      font-size: var(--nu-font-12, 0.75rem);
      font-weight: 500;
      color: rgba(255, 255, 255, 0.75);
    }

    .demo-saldo {
      font-size: var(--nu-font-12, 0.75rem);
      color: var(--nu-hero-success);
      font-weight: 500;
    }

    .demo-chips {
      display: flex;
      flex-wrap: wrap;
      gap: var(--nu-space-6);
    }

    .demo-chip {
      display: inline-flex;
      align-items: center;
      gap: var(--nu-space-4);
      font-size: var(--nu-font-12, 0.75rem);
      color: rgba(255, 255, 255, 0.9);
      background: rgba(255, 255, 255, 0.08);
      border-radius: var(--nu-radius-control, 4px);
      padding: 2px 6px;
    }

    .demo-chip ion-icon {
      font-size: 13px;
      color: var(--nu-hero-accent);
    }

    .pilares-lista {
      display: flex;
      flex-direction: column;
      gap: var(--nu-space-8);
      list-style: none;
      padding: 0;
      margin: 0;
    }

    .pilar-item {
      display: flex;
      align-items: center;
      gap: var(--nu-space-12);
      padding: var(--nu-space-8) var(--nu-space-12);
      border-radius: var(--nu-radius-control, 6px);
      background: rgba(255, 255, 255, 0.04);
      border: 1px solid rgba(255, 255, 255, 0.08);
      transition:
        background-color 150ms ease-out,
        border-color 150ms ease-out;
    }

    .pilar-item:hover {
      background: rgba(255, 255, 255, 0.07);
      border-color: rgba(255, 255, 255, 0.16);
    }

    .pilar-icono {
      display: flex;
      align-items: center;
      justify-content: center;
      inline-size: 28px;
      block-size: 28px;
      border-radius: var(--nu-radius-control, 6px);
      background-color: rgba(255, 255, 255, 0.12);
      color: var(--nu-hero-accent);
      flex-shrink: 0;
      font-size: 16px;
    }

    .pilar-contenido {
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .pilar-contenido strong {
      font-size: var(--nu-font-13, 0.8125rem);
      font-weight: 600;
      color: var(--nu-hero-text);
      line-height: 1.25;
    }

    .pilar-contenido span {
      font-size: var(--nu-font-12, 0.75rem);
      color: rgba(255, 255, 255, 0.75);
      line-height: 1.35;
    }

    .identidad-pie {
      margin-block-start: var(--nu-space-12);
      padding-block-start: var(--nu-space-8);
      border-block-start: 1px solid rgba(255, 255, 255, 0.12);
    }

    .insignia-mexico {
      display: inline-flex;
      align-items: center;
      gap: var(--nu-space-8);
      font-size: var(--nu-font-12, 0.75rem);
      color: rgba(255, 255, 255, 0.75);
      font-weight: 500;
    }

    .insignia-punto {
      inline-size: 7px;
      block-size: 7px;
      border-radius: 50%;
      background-color: var(--nu-hero-success);
      flex-shrink: 0;
    }

    /* Columna derecha: Formulario centrado con atmósfera y Glassmorphism */
    .columna-formulario {
      position: relative;
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: var(--nu-space-16);
      box-sizing: border-box;
      min-block-size: 100%;
      overflow-y: auto;
      background-color: var(--nu-bg);
      background-image:
        radial-gradient(circle at 85% 15%, rgba(var(--nu-primary-rgb), 0.08) 0%, transparent 45%),
        radial-gradient(circle at 15% 85%, rgba(var(--nu-accent-rgb), 0.04) 0%, transparent 40%);
    }

    @media (min-width: 992px) {
      .columna-formulario {
        padding: var(--nu-space-24) var(--nu-space-32);
      }
    }

    :host-context(.ion-palette-dark) .columna-formulario {
      background-color: var(--nu-bg);
      background-image:
        radial-gradient(circle at 85% 15%, rgba(var(--nu-primary-rgb), 0.14) 0%, transparent 50%),
        radial-gradient(circle at 15% 85%, rgba(var(--nu-accent-rgb), 0.06) 0%, transparent 40%);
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
      gap: var(--nu-space-6);
      padding: var(--nu-space-6) var(--nu-space-12);
      background: rgba(var(--nu-bg-rgb), 0.7);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border: 1px solid var(--nu-border);
      border-radius: var(--nu-radius-etiqueta, 999px);
      color: var(--nu-text);
      cursor: pointer;
      font-size: var(--nu-font-12, 0.75rem);
      font-weight: 500;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
      transition:
        background-color 150ms ease-out,
        border-color 150ms ease-out,
        transform 150ms ease-out;
    }

    .boton-alternar-tema:hover {
      background: var(--nu-surface-2);
      border-color: var(--nu-text-muted);
      transform: translateY(-1px);
    }

    .boton-alternar-tema:focus-visible {
      outline: var(--nu-focus-width) solid var(--nu-primary);
      outline-offset: var(--nu-focus-offset);
    }

    .boton-alternar-tema ion-icon {
      font-size: 15px;
      color: var(--nu-primary);
    }

    .envoltorio-formulario {
      inline-size: 100%;
      max-inline-size: 25.5rem;
      margin: auto 0;
      display: flex;
      flex-direction: column;
      animation: aparecerTarjeta 240ms cubic-bezier(0.16, 1, 0.3, 1);
    }

    @keyframes aparecerTarjeta {
      from {
        opacity: 0;
        transform: translateY(8px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    /* Tarjeta glassy con bordes definidos y profundidad sutil */
    .tarjeta-formulario {
      inline-size: 100%;
      background: rgba(255, 255, 255, 0.88);
      backdrop-filter: blur(20px);
      -webkit-backdrop-filter: blur(20px);
      border: 1px solid rgba(var(--nu-text-rgb), 0.12);
      border-radius: 12px;
      padding: var(--nu-space-20);
      box-shadow:
        0 16px 36px -8px rgba(var(--nu-primary-rgb), 0.1),
        0 0 0 1px rgba(255, 255, 255, 0.7) inset;
      box-sizing: border-box;
    }

    @media (min-width: 600px) {
      .tarjeta-formulario {
        padding: var(--nu-space-24);
      }
    }

    :host-context(.ion-palette-dark) .tarjeta-formulario {
      background: rgba(28, 31, 29, 0.82);
      border: 1px solid rgba(255, 255, 255, 0.1);
      box-shadow:
        0 20px 44px -10px rgba(0, 0, 0, 0.55),
        0 0 0 1px rgba(255, 255, 255, 0.05) inset;
    }

    .formulario-cabecera {
      margin-block-end: var(--nu-space-16);
    }

    .marca-movil {
      display: inline-flex;
      align-items: center;
      gap: var(--nu-space-8);
      margin-block-end: var(--nu-space-8);
    }

    .marca-movil .marca-nombre {
      color: var(--nu-text);
      font-size: var(--nu-font-18, 1.125rem);
    }

    @media (min-width: 992px) {
      .marca-movil {
        display: none;
      }
    }

    .insignia-seguridad {
      display: inline-flex;
      align-items: center;
      gap: var(--nu-space-4);
      font-size: var(--nu-font-12, 0.75rem);
      font-weight: 500;
      color: var(--nu-primary);
      background: var(--nu-primary-soft);
      border-radius: var(--nu-radius-etiqueta, 999px);
      padding: 2px 8px;
      margin-block-end: var(--nu-space-8);
    }

    .insignia-seguridad ion-icon {
      font-size: 13px;
    }

    h1 {
      margin: 0 0 var(--nu-space-4);
      font-size: var(--nu-font-20, 1.25rem);
      font-weight: 600;
      color: var(--nu-text);
      letter-spacing: -0.02em;
    }

    .detalle {
      margin: 0;
      font-size: var(--nu-font-13, 0.8125rem);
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
