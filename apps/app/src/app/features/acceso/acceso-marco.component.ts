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
        <!-- Columna izquierda: Showcase comercial y propuesta de valor (Desktop) -->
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
              <div class="titular-bloque">
                <h2 class="lema-titular">Todo tu control comercial en un solo lugar.</h2>
                <p class="lema-parrafo">
                  La plataforma que reemplaza la libreta, el chat y las hojas de cálculo para micro
                  y pequeñas empresas de México.
                </p>
              </div>

              <!-- Cuatro pilares clave de la plataforma -->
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
                    <strong>Ciclo de venta sin recaptura</strong>
                    <span>Convierte cotizaciones a pedidos y notas de entrega al instante.</span>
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
                <li class="pilar-item">
                  <div class="pilar-icono">
                    <ion-icon name="cloud-offline-outline" aria-hidden="true" />
                  </div>
                  <div class="pilar-contenido">
                    <strong>Operación continua sin internet</strong>
                    <span
                      >Continúa registrando aun sin red; sincronización automática al volver.</span
                    >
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

        <!-- Columna derecha: Barra superior en flujo normal y tarjeta de acceso centrada -->
        <section class="columna-formulario" aria-label="Acceso a la plataforma">
          <div class="barra-superior-formulario" [class.amplia]="ancho() === 'amplio'">
            <div class="marca-movil">
              <div class="marca-monograma movil">
                <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">
                  <path d="M5 27V5h5l12 15V5h5v22h-5L10 12v15Z" fill="currentColor" />
                </svg>
              </div>
              <span class="marca-nombre">Núcleo</span>
            </div>

            <button
              type="button"
              class="boton-alternar-tema"
              (click)="tema.alternar()"
              [attr.aria-label]="
                tema.esOscuro() ? 'Oscuro: cambiar a modo claro' : 'Claro: cambiar a modo oscuro'
              "
              [title]="
                tema.esOscuro() ? 'Oscuro: cambiar a modo claro' : 'Claro: cambiar a modo oscuro'
              "
            >
              <span class="control-segmento" [class.activo]="!tema.esOscuro()" aria-hidden="true">
                <ion-icon name="sunny-outline" />
              </span>
              <span class="control-segmento" [class.activo]="tema.esOscuro()" aria-hidden="true">
                <ion-icon name="moon-outline" />
              </span>
              <span class="etiqueta-tema">{{ tema.esOscuro() ? 'Oscuro' : 'Claro' }}</span>
            </button>
          </div>

          <div class="envoltorio-formulario" [class.amplio]="ancho() === 'amplio'">
            <div class="tarjeta-formulario">
              <header class="formulario-cabecera">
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
      min-block-size: 100dvh;
      box-sizing: border-box;
      background: var(--nu-bg);
      color: var(--nu-text);
    }
    .columna-identidad {
      display: none;
    }
    @media (min-width: 992px) {
      .columna-identidad {
        display: flex;
        flex-direction: column;
        inline-size: 44%;
        min-inline-size: 26rem;
        max-inline-size: 35rem;
        padding: var(--nu-space-32);
        background:
          radial-gradient(circle at 15% 15%, rgba(var(--nu-primary-rgb), 0.25) 0%, transparent 45%),
          linear-gradient(
              160deg,
              var(--nu-hero-bg-start),
              var(--nu-hero-bg-mid) 50%,
              var(--nu-hero-bg-end)
            )
            var(--nu-hero-bg-start);
        color: var(--nu-hero-text);
        box-sizing: border-box;
        overflow-y: auto;
      }
      .envoltorio-formulario.amplio {
        max-inline-size: 32rem;
      }
    }
    :host-context(.ion-palette-dark) .columna-identidad {
      border-inline-end: 1px solid color-mix(in srgb, var(--nu-border) 35%, transparent);
    }
    .identidad-contenido {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      min-block-size: 100%;
      margin: 0 auto;
      inline-size: 100%;
      max-inline-size: 28rem;
      gap: var(--nu-space-24);
    }
    .marca-contenedor,
    .marca-movil {
      display: inline-flex;
      align-items: center;
      gap: var(--nu-space-12);
    }
    .marca-movil {
      gap: var(--nu-space-8);
    }
    .marca-monograma {
      display: grid;
      place-items: center;
      inline-size: 40px;
      block-size: 40px;
      border-radius: var(--nu-radius-surface);
      background: rgba(255, 255, 255, 0.12);
      border: 1px solid rgba(255, 255, 255, 0.22);
      color: var(--nu-hero-text);
      flex-shrink: 0;
    }
    .marca-monograma svg {
      inline-size: 22px;
      block-size: 22px;
    }
    .marca-monograma.movil {
      inline-size: 32px;
      block-size: 32px;
      border-radius: var(--nu-radius-control);
      background: var(--nu-primary);
      color: var(--nu-on-primary);
      border: 0;
    }
    .marca-monograma.movil svg {
      inline-size: 18px;
      block-size: 18px;
    }
    .marca-titular,
    .identidad-cuerpo,
    .titular-bloque,
    .pilares-lista,
    .pilar-contenido,
    .envoltorio-formulario,
    .formulario-cabecera {
      display: flex;
      flex-direction: column;
    }
    .marca-titular {
      gap: 2px;
    }
    .marca-nombre {
      font-size: var(--nu-font-20);
      font-weight: var(--nu-font-semibold);
      color: var(--nu-hero-text);
      letter-spacing: -0.02em;
      line-height: 1.1;
    }
    .marca-movil .marca-nombre {
      color: var(--nu-text);
      font-size: var(--nu-font-18);
    }
    .marca-etiqueta {
      font-size: var(--nu-font-12);
      font-weight: var(--nu-font-medium);
      color: var(--nu-hero-accent);
      text-transform: uppercase;
      letter-spacing: 0.06em;
    }
    .identidad-cuerpo {
      gap: var(--nu-space-24);
      margin-block: auto;
    }
    .titular-bloque {
      gap: var(--nu-space-8);
    }
    .lema-titular {
      margin: 0;
      font-size: var(--nu-font-24);
      font-weight: var(--nu-font-semibold);
      line-height: var(--nu-leading-heading);
      letter-spacing: -0.02em;
    }
    .lema-parrafo {
      margin: 0;
      font-size: var(--nu-font-14);
      color: rgba(255, 255, 255, 0.84);
      line-height: var(--nu-leading-body);
    }
    .pilares-lista {
      gap: var(--nu-space-12);
      list-style: none;
      padding: 0;
      margin: 0;
    }
    .pilar-item {
      display: flex;
      align-items: flex-start;
      gap: var(--nu-space-12);
      padding: var(--nu-space-12) var(--nu-space-16);
      border-radius: var(--nu-radius-surface);
      background: rgba(255, 255, 255, 0.06);
      border: 1px solid rgba(255, 255, 255, 0.12);
      transition: 150ms ease-out;
    }
    .pilar-item:hover {
      background: rgba(255, 255, 255, 0.1);
      border-color: rgba(255, 255, 255, 0.22);
      transform: translateX(2px);
    }
    .pilar-icono {
      display: grid;
      place-items: center;
      inline-size: 32px;
      block-size: 32px;
      border-radius: var(--nu-radius-control);
      background: rgba(255, 255, 255, 0.12);
      color: var(--nu-hero-accent);
      flex-shrink: 0;
      font-size: 18px;
      margin-block-start: 2px;
    }
    .pilar-contenido {
      gap: var(--nu-space-4);
    }
    .pilar-contenido strong {
      font-size: var(--nu-font-14);
      font-weight: var(--nu-font-semibold);
      line-height: 1.3;
    }
    .pilar-contenido span {
      font-size: var(--nu-font-12);
      color: rgba(255, 255, 255, 0.8);
      line-height: 1.4;
    }
    .identidad-pie {
      padding-block-start: var(--nu-space-12);
      border-block-start: 1px solid rgba(255, 255, 255, 0.14);
    }
    .insignia-mexico {
      display: inline-flex;
      align-items: center;
      gap: var(--nu-space-8);
      font-size: var(--nu-font-12);
      color: rgba(255, 255, 255, 0.82);
    }
    .insignia-punto {
      inline-size: 8px;
      block-size: 8px;
      border-radius: 50%;
      background: var(--nu-hero-success);
    }
    .columna-formulario {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: max(var(--nu-space-16), env(safe-area-inset-top))
        max(var(--nu-space-16), env(safe-area-inset-right))
        max(var(--nu-space-24), env(safe-area-inset-bottom))
        max(var(--nu-space-16), env(safe-area-inset-left));
      gap: var(--nu-space-16);
      box-sizing: border-box;
      min-block-size: 100%;
      background:
        radial-gradient(circle at 85% 15%, rgba(var(--nu-primary-rgb), 0.08) 0%, transparent 45%),
        radial-gradient(circle at 15% 85%, rgba(var(--nu-accent-rgb), 0.04) 0%, transparent 40%)
          var(--nu-bg);
    }
    @media (min-width: 600px) {
      .columna-formulario {
        padding: var(--nu-space-24);
      }
      .tarjeta-formulario {
        padding: var(--nu-space-32);
      }
    }
    @media (min-width: 992px) {
      .columna-formulario {
        padding: var(--nu-space-24) var(--nu-space-32);
      }
    }
    .barra-superior-formulario {
      display: flex;
      align-items: center;
      justify-content: space-between;
      inline-size: 100%;
      max-inline-size: 27rem;
      margin-inline: auto;
      gap: var(--nu-space-12);
    }
    @media (min-width: 992px) {
      .barra-superior-formulario,
      .barra-superior-formulario.amplia {
        max-inline-size: none;
        justify-content: flex-end;
      }
      .marca-movil {
        display: none;
      }
    }
    .boton-alternar-tema {
      display: inline-flex;
      align-items: center;
      gap: var(--nu-space-8);
      min-block-size: var(--nu-touch-min);
      padding: var(--nu-space-4) var(--nu-space-12) var(--nu-space-4) var(--nu-space-4);
      background: var(--nu-surface);
      border: 1px solid color-mix(in srgb, var(--nu-border) 65%, transparent);
      border-radius: var(--nu-radius-etiqueta);
      color: var(--nu-text);
      cursor: pointer;
      transition: 150ms ease-out;
    }
    .boton-alternar-tema:hover {
      border-color: var(--nu-text-muted);
      transform: translateY(-1px);
    }
    .boton-alternar-tema:focus-visible {
      outline: var(--nu-focus-width) solid var(--nu-primary);
      outline-offset: var(--nu-focus-offset);
    }
    .control-segmento {
      display: grid;
      place-items: center;
      inline-size: 32px;
      block-size: 32px;
      border-radius: 50%;
      color: var(--nu-text-muted);
      font-size: 16px;
      transition: 150ms ease-out;
    }
    .control-segmento.activo {
      background: var(--nu-primary-soft);
      color: var(--nu-primary);
    }
    .etiqueta-tema {
      font-size: var(--nu-font-12);
      font-weight: var(--nu-font-semibold);
      user-select: none;
    }
    .envoltorio-formulario {
      inline-size: 100%;
      max-inline-size: 27rem;
      margin: auto;
      animation: aparecerTarjeta 200ms var(--nu-motion-easing);
    }
    @keyframes aparecerTarjeta {
      from {
        opacity: 0;
        transform: translateY(6px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }
    .tarjeta-formulario {
      inline-size: 100%;
      background: var(--nu-surface);
      border: 1px solid color-mix(in srgb, var(--nu-border) 48%, transparent);
      border-radius: 12px;
      padding: var(--nu-space-24);
      box-shadow: 0 12px 32px -12px rgba(var(--nu-text-rgb), 0.1);
      box-sizing: border-box;
    }
    :host-context(.ion-palette-dark) .tarjeta-formulario {
      box-shadow: 0 16px 36px -12px rgba(0, 0, 0, 0.45);
    }
    .formulario-cabecera {
      align-items: flex-start;
      margin-block-end: var(--nu-space-24);
    }
    .insignia-seguridad {
      display: inline-flex;
      align-items: center;
      gap: var(--nu-space-4);
      font-size: var(--nu-font-12);
      font-weight: var(--nu-font-semibold);
      color: var(--nu-primary);
      background: var(--nu-primary-soft);
      border-radius: var(--nu-radius-etiqueta);
      padding: var(--nu-space-4) var(--nu-space-12);
      margin-block-end: var(--nu-space-12);
    }
    h1 {
      margin: 0 0 var(--nu-space-8);
      font-size: var(--nu-font-24);
      font-weight: var(--nu-font-semibold);
      letter-spacing: -0.02em;
      line-height: var(--nu-leading-heading);
    }
    .detalle {
      margin: 0;
      font-size: var(--nu-font-14);
      color: var(--nu-text-muted);
      line-height: var(--nu-leading-body);
    }
    .formulario-cuerpo {
      min-inline-size: 0;
    }
    @media (prefers-reduced-motion: reduce) {
      .envoltorio-formulario {
        animation: none;
      }
    }
  `,
})
export class AccesoMarcoComponent {
  readonly tema = inject(TemaService);
  readonly titulo = input.required<string>();
  readonly descripcion = input.required<string>();
  readonly ancho = input<'estandar' | 'amplio'>('estandar');
}
