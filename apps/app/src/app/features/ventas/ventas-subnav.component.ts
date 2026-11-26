import { Component, computed, inject, input, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { IonLabel, IonSegment, IonSegmentButton } from '@ionic/angular';
import { AccesoService } from '../../core/acceso.service.js';
import { BASE_NAVEGACION } from '../../core/destinos.js';
import { seccionesVentas, type SeccionVentas } from '../../core/navegacion-ventas.js';

@Component({
  selector: 'nu-ventas-subnav',
  host: { '[class.sin-alternativas]': 'secciones().length < 2' },
  imports: [IonLabel, IonSegment, IonSegmentButton],
  template: `@if (secciones().length > 1) {
    <ion-segment
      aria-label="Documentos de venta"
      [value]="seccion()"
      (ionChange)="ir($event.detail.value)"
    >
      @for (seccion of secciones(); track seccion.clave) {
        <ion-segment-button [value]="seccion.clave"
          ><ion-label>{{ seccion.titulo }}</ion-label></ion-segment-button
        >
      }
    </ion-segment>
  }`,
  styles: `
    :host(.sin-alternativas) {
      display: none;
    }
    :host {
      display: block;
      margin-bottom: var(--nu-space-16);
    }
    ion-segment {
      background: var(--nu-surface);
      border-bottom: 1px solid var(--nu-borde-suave);
    }
    ion-segment-button {
      min-width: 0;
      min-height: var(--nu-touch-min);
      --color: var(--nu-text-muted);
      --color-checked: var(--nu-primary);
      --indicator-color: var(--nu-primary);
      --padding-start: var(--nu-space-8);
      --padding-end: var(--nu-space-8);
      font-size: var(--nu-font-14);
      text-transform: none;
      letter-spacing: normal;
    }
    ion-label {
      white-space: normal;
      line-height: var(--nu-leading-heading);
    }
    @media (min-width: 768px) {
      :host {
        display: none;
      }
    }
  `,
})
export class VentasSubnavComponent {
  private readonly acceso = inject(AccesoService);
  private readonly router = inject(Router);
  private readonly base = inject(BASE_NAVEGACION);
  private readonly segmento = viewChild(IonSegment);
  readonly seccion = input.required<SeccionVentas['clave']>();
  readonly secciones = computed(() => seccionesVentas(this.acceso));

  ir(valor: unknown): void {
    const seccion = this.secciones().find((s) => s.clave === valor);
    // Ionic conserva las listas en caché: el segmento debe representar esa lista
    // al volver, aunque el control haya cambiado su valor antes de navegar.
    const segmento = this.segmento();
    if (segmento) segmento.value = this.seccion();
    if (!seccion || this.seccion() === seccion.clave) return;
    void this.router.navigateByUrl(`${this.base}/ventas/${seccion.clave}`);
  }
}
