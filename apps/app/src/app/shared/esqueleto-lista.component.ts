import { Component, computed, input } from '@angular/core';
import { IonItem, IonLabel, IonList, IonSkeletonText } from '@ionic/angular';

@Component({
  selector: 'nu-esqueleto-lista',
  standalone: true,
  imports: [IonItem, IonLabel, IonList, IonSkeletonText],
  template: `
    <span class="sr-only" role="status">Cargando lista.</span>
    <ion-list aria-hidden="true">
      @for (fila of indices(); track fila) {
        <ion-item>
          <ion-label><ion-skeleton-text /><ion-skeleton-text class="secundario" /></ion-label>
        </ion-item>
      }
    </ion-list>
  `,
  styles: `
    ion-list {
      padding: 0;
    }
    ion-skeleton-text {
      height: var(--nu-space-16);
      margin-block: var(--nu-space-4);
      --background: var(--nu-surface-2);
    }
    .secundario {
      width: 60%;
      height: var(--nu-space-12);
    }
  `,
})
export class EsqueletoListaComponent {
  readonly filas = input(3);
  readonly indices = computed(() =>
    Array.from(
      {
        length: Number.isFinite(this.filas())
          ? Math.max(1, Math.min(10, Math.trunc(this.filas())))
          : 3,
      },
      (_, i) => i,
    ),
  );
}
