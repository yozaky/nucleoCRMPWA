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
        <h1>{{ textos.titulo }}</h1>
        <section aria-labelledby="estado-sync">
          <h2 id="estado-sync">Cambios de este dispositivo</h2>
          @if (estado.etiquetaGuardado(); as etiqueta) {
            <p class="estado-guardado" [class.atencion]="estado.estadoGuardado() === 'atencion'">
              {{ etiqueta }}
            </p>
          }
          <p>{{ estado.mensaje() }}</p>
          @if (estado.ocupado()) {
            <ion-progress-bar type="indeterminate" aria-hidden="true" />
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
              <div>
                <dt>Por revisar</dt>
                <dd class="nu-cifra">{{ cola.errores }}</dd>
              </div>
            </dl>
          } @else {
            <ion-skeleton-text [animated]="false" aria-label="Leyendo cambios guardados" />
          }
          <ion-button
            id="guardado-sincronizar"
            [disabled]="!estado.puedeSincronizar()"
            (click)="estado.sync.sincronizarAhora()"
            >{{
              estado.estadoGuardado() === 'atencion' ? textos.reintentar : 'Sincronizar ahora'
            }}</ion-button
          >
          <p class="ayuda">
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
      padding: 16px 24px 28px;
      max-width: none;
      width: 100%;
    }
    h1 {
      margin: 0 0 var(--nu-space-24);
      font-size: var(--nu-font-30);
      line-height: 1.25;
      font-weight: var(--nu-font-semibold);
    }
    h2 {
      margin: 0 0 var(--nu-space-16);
      font-size: var(--nu-font-20);
      font-weight: var(--nu-font-semibold);
    }
    section {
      max-width: 40rem;
    }
    p {
      margin: 0 0 var(--nu-space-16);
    }
    .estado-guardado {
      font-weight: var(--nu-font-semibold);
      color: var(--nu-primary);
    }
    .estado-guardado.atencion {
      color: var(--nu-danger);
    }
    .ayuda {
      margin-top: var(--nu-space-16);
      color: var(--nu-text-muted);
      font-size: var(--nu-font-14);
    }
    dl {
      margin: 0 0 var(--nu-space-16);
      border-top: var(--nu-border-width) solid var(--nu-border);
    }
    dl div {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: var(--nu-space-16);
      min-height: var(--nu-space-48);
      border-bottom: var(--nu-border-width) solid var(--nu-border);
    }
    dd {
      margin: 0;
      text-align: right;
    }
    ion-button {
      margin: 0;
      --box-shadow: none;
      min-height: var(--nu-touch-min);
    }
    ion-skeleton-text {
      height: var(--nu-space-48);
    }
    @media (min-width: 992px) {
      .sincronizacion {
        padding: var(--nu-space-32);
      }
    }
  `,
})
export class SyncPage {
  readonly textos = TEXTOS_INTERFAZ.sincronizacion;
  readonly estado = inject(EstadoSyncService);
}
