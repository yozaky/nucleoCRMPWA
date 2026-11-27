import { Component, inject } from '@angular/core';
import { IonButton, IonContent, IonProgressBar, IonSkeletonText } from '@ionic/angular';
import { EstadoSyncService } from '../../core/estado-sync.service.js';
import { RevisionComponent } from './revision.component.js';
import { TEXTOS_INTERFAZ } from '../../core/textos-interfaz.js';

@Component({
  selector: 'nu-sync',
  imports: [IonButton, IonContent, IonProgressBar, IonSkeletonText, RevisionComponent],
  template: `
    <ion-content>
      <main class="sincronizacion">
        <header class="cabecera-sync">
          <div>
            <h1>{{ textos.titulo }}</h1>
            <p class="ayuda">Consulta el estado de los cambios de este dispositivo.</p>
          </div>
          <ion-button
            id="guardado-sincronizar"
            [disabled]="!estado.puedeSincronizar()"
            (click)="estado.sync.sincronizarAhora()"
          >
            {{
              estado.ocupado()
                ? 'Sincronizando…'
                : estado.estadoGuardado() === 'atencion'
                  ? textos.reintentar
                  : 'Sincronizar ahora'
            }}
          </ion-button>
        </header>
        <section class="panel-sync" aria-labelledby="estado-sync">
          <h2 id="estado-sync">Cambios de este dispositivo</h2>
          @if (estado.etiquetaGuardado(); as etiqueta) {
            <p class="estado-guardado" [class.atencion]="estado.estadoGuardado() === 'atencion'">
              {{ etiqueta }}
            </p>
          }
          <p class="estado-actual" role="status" aria-live="polite" aria-atomic="true">
            {{ estado.mensaje() }}
          </p>
          @if (estado.ocupado()) {
            <ion-progress-bar type="indeterminate" aria-label="Sincronización en curso" />
          }
          @if (estado.sync.cola(); as cola) {
            <dl>
              <div>
                <dt>Pendientes de enviar</dt>
                <dd class="nu-cifra">{{ cola.pendientes }}</dd>
              </div>
              <div>
                <dt>Enviando</dt>
                <dd class="nu-cifra">{{ cola.enviando }}</dd>
              </div>
              <div [class.requiere-revision]="cola.errores > 0">
                <dt>Por revisar</dt>
                <dd class="nu-cifra">{{ cola.errores }}</dd>
              </div>
            </dl>
          } @else {
            <ion-skeleton-text [animated]="false" aria-label="Leyendo cambios guardados" />
          }
          <p class="ayuda ayuda-pie">
            Los cambios siguen guardados si no se pueden enviar. Mantén Núcleo abierto mientras
            sincroniza.
          </p>
        </section>
        <nu-revision-sync />
      </main>
    </ion-content>
  `,
  styles: `
    .sincronizacion {
      max-width: 76rem;
      margin-inline: auto;
      padding: 16px 24px 28px;
    }
    .cabecera-sync {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 16px;
      padding: 22px 26px;
      margin-block-end: 20px;
      background: var(--nu-surface);
      border: 1px solid var(--nu-borde-suave);
      border-block-start: 3px solid var(--nu-primary);
      border-radius: var(--nu-radius-panel);
      box-shadow: var(--nu-elevacion-panel);
      position: relative;
      overflow: hidden;
    }
    .cabecera-sync::after {
      content: '';
      position: absolute;
      inset-block-start: -24px;
      inset-inline-end: -24px;
      inline-size: 96px;
      block-size: 96px;
      border-radius: 50%;
      background: color-mix(in srgb, var(--nu-primary) 7%, transparent);
      pointer-events: none;
    }
    .estado-guardado {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      margin: 10px 0 0;
      padding: 4px 12px;
      border-radius: var(--nu-radius-etiqueta);
      background: var(--nu-primary-soft);
      font-size: var(--nu-font-12);
      font-weight: var(--nu-font-semibold);
      color: var(--nu-primary);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .estado-guardado.atencion {
      background: var(--nu-danger-soft);
      color: var(--nu-danger);
    }
    .ayuda-pie {
      margin-top: 16px;
    }
    h1,
    h2 {
      font-weight: var(--nu-font-semibold);
      margin: 0 0 4px;
      letter-spacing: -0.02em;
    }
    h1 {
      font-size: var(--nu-font-30);
    }
    h2 {
      font-size: var(--nu-font-20);
    }
    p {
      margin: 0;
    }
    .ayuda {
      font-size: var(--nu-font-14);
      color: var(--nu-text-muted);
    }
    .panel-sync {
      padding: 22px 24px;
      border: 1px solid var(--nu-borde-suave);
      border-radius: var(--nu-radius-panel);
      background: var(--nu-surface);
      box-shadow: var(--nu-elevacion-panel);
    }
    .estado-actual {
      margin-block: 14px;
      padding: 12px 16px;
      background: var(--nu-primary-soft);
      color: var(--nu-primary);
      border-radius: 12px;
      font-weight: var(--nu-font-medium);
    }
    dl {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
      margin: 16px 0 0;
    }
    dl > div {
      padding: 14px 16px;
      border-radius: 14px;
      background: var(--nu-surface-2);
      border: 1px solid var(--nu-borde-suave);
    }
    dt {
      color: var(--nu-text-muted);
      font-size: var(--nu-font-12);
      font-weight: var(--nu-font-semibold);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    dd {
      margin: 6px 0 0;
      font-size: var(--nu-font-24);
      font-weight: var(--nu-font-semibold);
      font-variant-numeric: tabular-nums;
    }
    .requiere-revision dd {
      color: var(--nu-warning);
    }
    ion-button {
      margin: 0;
      --box-shadow: none;
      min-height: 44px;
    }
    ion-skeleton-text {
      height: 48px;
    }
    @media (max-width: 575px) {
      .sincronizacion {
        padding-inline: 16px;
      }
    }
  `,
})
export class SyncPage {
  readonly textos = TEXTOS_INTERFAZ.sincronizacion;
  readonly estado = inject(EstadoSyncService);
}
